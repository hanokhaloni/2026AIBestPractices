import { MAX_ATTEMPTS, retryDelayMs } from '../domain/retry.js';
import type { Logger, Notifier, Outbox, OutboxItem } from './ports.js';

const BATCH_SIZE = 10;
const LEASE_MS = 30_000;

/** Delivers saved notifications in the background, so a slow receiver never delays a user. */
export class NotificationWorker {
  #timer: NodeJS.Timeout | undefined;
  #running: Promise<void> = Promise.resolve();
  #stopped = false;

  constructor(
    private readonly outbox: Outbox,
    private readonly notifier: Notifier,
    private readonly log: Logger,
    private readonly intervalMs = 1_000,
  ) {}

  start(): void {
    this.#timer = setTimeout(() => {
      this.#running = this.#tick();
    }, this.intervalMs);
  }

  /** Waits for the current batch, so a deploy does not cut a delivery in half. */
  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#timer);
    await this.#running;
  }

  async runOnce(): Promise<number> {
    const items = await this.outbox.claim(BATCH_SIZE, LEASE_MS);
    await Promise.all(items.map((item) => this.#deliver(item)));
    return items.length;
  }

  async #tick(): Promise<void> {
    try {
      await this.runOnce();
    } catch (error) {
      this.log.error({ err: error }, 'notification batch failed; will try again');
    }
    if (!this.#stopped) this.start();
  }

  async #deliver({ event, attempt }: OutboxItem): Promise<void> {
    const context = { eventId: event.id, correlationId: event.correlationId, attempt };
    const result = await this.notifier.send(event);
    if (result.ok) {
      await this.outbox.markDelivered(event.id);
      this.log.info(context, 'notification delivered');
    } else if (result.retryable && attempt < MAX_ATTEMPTS) {
      const delayMs = retryDelayMs(attempt);
      await this.outbox.scheduleRetry(event.id, delayMs, result.error);
      this.log.warn({ ...context, delayMs, reason: result.error }, 'notification will be retried');
    } else {
      await this.outbox.markFailed(event.id, result.error);
      this.log.error({ ...context, reason: result.error }, 'notification gave up');
    }
  }
}
