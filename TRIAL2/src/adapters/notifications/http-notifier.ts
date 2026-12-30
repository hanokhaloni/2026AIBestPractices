import type { DeliveryResult, NotificationEvent, Notifier } from '../../app/ports.js';

interface Options {
  url: string;
  token: string;
  timeoutMs?: number;
}

/** The only place that knows how the external notification service works. */
export class HttpNotifier implements Notifier {
  constructor(private readonly options: Options) {}

  async send(event: NotificationEvent): Promise<DeliveryResult> {
    try {
      const response = await fetch(this.options.url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.options.token}`,
          'content-type': 'application/json',
          // The receiver ignores an id it has already seen, so a retry is safe.
          'idempotency-key': event.id,
          'x-correlation-id': event.correlationId,
        },
        body: JSON.stringify(event),
        redirect: 'error',
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 3_000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        const retryable =
          response.status >= 500 || response.status === 408 || response.status === 429;
        return { ok: false, retryable, error: `HTTP ${response.status}` };
      }
      // A proxy error page can also arrive as 200, so check what was said, not only the status.
      const body: unknown = await response.json().catch(() => null);
      const accepted =
        typeof body === 'object' && body !== null && 'accepted' in body && body.accepted === true;
      return accepted ? { ok: true } : { ok: false, retryable: true, error: 'unexpected response' };
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      return { ok: false, retryable: true, error: timedOut ? 'timeout' : 'connection failed' };
    }
  }
}
