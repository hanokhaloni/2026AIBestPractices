import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { startSystem, type System } from '../support/system.js';

let db: TestDatabase;
let system: System;

beforeAll(async () => {
  db = await createTestDatabase();
  system = await startSystem(db.url, { APP_VERSION: '9.9.9' });
});
afterAll(async () => {
  await system.stop();
  await db.drop();
});

describe('supportability', () => {
  it('reports health and the running version', async () => {
    for (const check of ['live', 'ready']) {
      const response = await fetch(`${system.server.url}/health/${check}`);
      expect(await response.json()).toEqual({ status: 'ok', version: '9.9.9' });
    }
  });

  it('follows one correlation id from the request to the log and the response', async () => {
    const headers = { 'x-correlation-id': 'support-case-42' };
    const response = await system.call('lead', 'GET', '/projects', undefined, headers);
    expect(response.headers.get('x-correlation-id')).toBe('support-case-42');
    expect(system.logs.some((line) => line.includes('"reqId":"support-case-42"'))).toBe(true);
  });

  it('replaces a correlation id that could forge log lines', async () => {
    const headers = { 'x-correlation-id': 'not a safe id' };
    const response = await system.call('lead', 'GET', '/projects', undefined, headers);
    expect(response.headers.get('x-correlation-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('writes neither tokens nor decision text to the log', async () => {
    const projectId = await db.addProject({ lead: 'lead' });
    await system.record('lead', projectId, 'Very private title');
    const token = await system.identity.token('lead');
    await system.call(null, 'GET', '/projects', undefined, { authorization: `Bearer ${token}` });
    const log = system.logs.join('');
    expect(log).not.toContain('Very private title');
    expect(log).not.toContain('Bearer');
    expect(log).not.toContain(token);
  });

  it('publishes the golden signals on the admin port only', async () => {
    await system.call('lead', 'GET', '/projects');
    const metrics = await (await fetch(`${system.server.adminUrl}/metrics`)).text();
    expect(metrics).toMatch(
      /http_request_duration_seconds_count\{method="GET",route="\/api\/v1\/projects",status="200"\}/,
    );
    expect(metrics).toContain('db_pool_connections{state="waiting"} 0');
    expect(metrics).toContain('notifications{state="failed"} 0');
    expect((await fetch(`${system.server.url}/metrics`)).status).toBe(404);
  });

  it('sends security headers', async () => {
    const { headers } = await fetch(`${system.server.url}/health/live`);
    expect(headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
  });
});
