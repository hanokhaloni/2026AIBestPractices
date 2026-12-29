import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HttpNotifier } from '../../src/adapters/notifications/http-notifier.js';
import type { NotificationEvent } from '../../src/app/ports.js';
import {
  startNotificationSimulator,
  type NotificationSimulator,
} from '../../tools/notification-simulator.js';

let simulator: NotificationSimulator;
let notifier: HttpNotifier;

const event = (): NotificationEvent => ({
  id: randomUUID(),
  type: 'decision.recorded',
  projectId: randomUUID(),
  decisionId: randomUUID(),
  occurredAt: new Date().toISOString(),
  correlationId: randomUUID(),
});

beforeAll(async () => {
  simulator = await startNotificationSimulator({ token: 'secret' });
  notifier = new HttpNotifier({ url: simulator.url, token: 'secret', timeoutMs: 200 });
});
beforeEach(() => {
  simulator.mode = 'ok';
});
afterAll(() => simulator.close());

describe('the notification contract', () => {
  it('sends an event the receiver accepts, and a repeat is counted once', async () => {
    const sent = event();
    expect(await notifier.send(sent)).toEqual({ ok: true });
    expect(await notifier.send(sent)).toEqual({ ok: true });
    expect(simulator.received).toEqual([sent]);
  });

  it.each([
    ['error', { retryable: true, error: 'HTTP 500' }],
    ['refuse', { retryable: false, error: 'HTTP 400' }],
    ['slow', { retryable: true, error: 'timeout' }],
    ['garbage', { retryable: true, error: 'unexpected response' }],
  ] as const)('handles a receiver in mode "%s"', async (mode, expected) => {
    simulator.mode = mode;
    expect(await notifier.send(event())).toEqual({ ok: false, ...expected });
  });

  it('treats a wrong token as permanent, because repeating it cannot help', async () => {
    const wrong = new HttpNotifier({ url: simulator.url, token: 'wrong' });
    expect(await wrong.send(event())).toEqual({ ok: false, retryable: false, error: 'HTTP 401' });
  });

  it('retries when nobody is listening', async () => {
    const nowhere = new HttpNotifier({ url: 'http://localhost:1/events', token: 'secret' });
    expect(await nowhere.send(event())).toMatchObject({ ok: false, retryable: true });
  });
});
