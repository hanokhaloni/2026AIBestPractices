import { describe, expect, it, vi } from 'vitest';
import { NotificationWorker } from '../../src/app/notification-worker.js';
import type { DeliveryResult, NotificationEvent, Outbox } from '../../src/app/ports.js';
import { MAX_ATTEMPTS, retryDelayMs } from '../../src/domain/retry.js';

const event: NotificationEvent = {
  id: 'e1',
  type: 'decision.recorded',
  projectId: 'p1',
  decisionId: 'd1',
  occurredAt: '2026-01-15T10:00:00.000Z',
  correlationId: 'correlation-1',
};

function setUp(attempt: number, result: DeliveryResult) {
  const outbox = {
    claim: vi.fn(async () => [{ event, attempt }]),
    markDelivered: vi.fn(async () => undefined),
    scheduleRetry: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
    counts: vi.fn(async () => ({ pending: 0, failed: 0 })),
  } satisfies Outbox;
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const worker = new NotificationWorker(outbox, { send: async () => result }, log, 5);
  return { outbox, log, worker };
}

describe('NotificationWorker', () => {
  it('marks a delivered event', async () => {
    const { outbox, worker } = setUp(1, { ok: true });
    await worker.runOnce();
    expect(outbox.markDelivered).toHaveBeenCalledWith('e1');
  });

  it('schedules another try after a temporary failure', async () => {
    const { outbox, worker } = setUp(2, { ok: false, retryable: true, error: 'timeout' });
    await worker.runOnce();
    expect(outbox.scheduleRetry).toHaveBeenCalledWith('e1', expect.any(Number), 'timeout');
    expect(outbox.markFailed).not.toHaveBeenCalled();
  });

  it.each([
    ['the last try fails', MAX_ATTEMPTS, true],
    ['the receiver refuses the event', 1, false],
  ])('gives up loudly when %s', async (_case, attempt, retryable) => {
    const { outbox, log, worker } = setUp(attempt, { ok: false, retryable, error: 'HTTP 4xx' });
    await worker.runOnce();
    expect(outbox.markFailed).toHaveBeenCalledWith('e1', 'HTTP 4xx');
    expect(log.error).toHaveBeenCalled();
  });

  it('keeps running after the database fails, and stops when asked', async () => {
    const { outbox, log, worker } = setUp(1, { ok: true });
    outbox.claim.mockRejectedValueOnce(new Error('database down'));
    worker.start();
    await vi.waitFor(() => expect(outbox.markDelivered).toHaveBeenCalled());
    expect(log.error).toHaveBeenCalledTimes(1);
    await worker.stop();
    const calls = outbox.claim.mock.calls.length;
    await new Promise((done) => setTimeout(done, 30));
    expect(outbox.claim).toHaveBeenCalledTimes(calls);
  });
});

describe('retryDelayMs', () => {
  it('doubles each time and never passes five minutes', () => {
    const longest = (attempt: number): number => retryDelayMs(attempt, () => 1);
    expect([1, 2, 3, 4].map(longest)).toEqual([1_000, 2_000, 4_000, 8_000]);
    expect(longest(30)).toBe(300_000);
  });

  it('spreads retries over half of the delay', () => {
    expect(retryDelayMs(3, () => 0)).toBe(2_000);
  });
});
