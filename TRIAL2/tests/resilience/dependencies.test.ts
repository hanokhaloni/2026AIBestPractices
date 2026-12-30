import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  startNotificationSimulator,
  type NotificationSimulator,
} from '../../tools/notification-simulator.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { startSystem, type System } from '../support/system.js';
import { startTcpProxy, type TcpProxy } from '../support/tcp-proxy.js';

let db: TestDatabase;
let proxy: TcpProxy;
let simulator: NotificationSimulator;
let system: System;
let projectId: string;

beforeAll(async () => {
  db = await createTestDatabase();
  const direct = new URL(db.url);
  proxy = await startTcpProxy(direct.hostname, Number(direct.port || 5432));
  const proxied = new URL(db.url);
  proxied.hostname = 'localhost';
  proxied.port = String(proxy.port);
  simulator = await startNotificationSimulator({ token: 'secret' });
  system = await startSystem(proxied.href, {
    NOTIFICATIONS_ENABLED: 'true',
    NOTIFICATIONS_URL: simulator.url,
    NOTIFICATIONS_TOKEN: 'secret',
  });
  projectId = await db.addProject({ lead: 'lead', client: 'client' });
});
afterAll(async () => {
  await system.stop();
  await simulator.close();
  await proxy.close();
  await db.drop();
});

const ready = async (): Promise<number> =>
  (await fetch(`${system.server.url}/health/ready`)).status;

describe('when the notification service is down', () => {
  it('users keep working, and the event arrives after it recovers', async () => {
    simulator.mode = 'error';
    const id = await system.record('lead', projectId);
    await vi.waitFor(() => expect(simulator.requests).toBeGreaterThan(0), 5_000);
    expect(simulator.received).toEqual([]);
    simulator.mode = 'ok';
    await vi.waitFor(
      () => expect(simulator.received.map(({ decisionId }) => decisionId)).toEqual([id]),
      10_000,
    );
  });
});

describe('when the database is down', () => {
  it('says so clearly, stays alive, and recovers without a restart', async () => {
    expect(await ready()).toBe(200);
    proxy.cut();
    const failed = await system.call('lead', 'GET', '/projects');
    expect(failed.status).toBe(503);
    expect(failed.headers.get('retry-after')).toBe('5');
    expect(failed.body['title']).toMatch(/temporarily unavailable/);
    expect(await ready()).toBe(503);
    expect((await fetch(`${system.server.url}/health/live`)).status).toBe(200);
    expect((await fetch(`${system.server.adminUrl}/metrics`)).status).toBe(200);
    proxy.restore();
    await vi.waitFor(async () => expect(await ready()).toBe(200), 5_000);
    expect((await system.call('lead', 'GET', '/projects')).status).toBe(200);
  });
});

describe('when the identity provider is down', () => {
  it('answers 503, not "please sign in"', async () => {
    const other = await startSystem(db.url, { OIDC_ISSUER: 'http://localhost:1' });
    const { status, body } = await other.call('lead', 'GET', '/projects');
    await other.stop();
    expect(status).toBe(503);
    expect(body['code']).toBe('unavailable');
  });
});
