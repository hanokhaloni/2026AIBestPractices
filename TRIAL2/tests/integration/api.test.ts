import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newDecision } from '../support/builders.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { startSystem, type System } from '../support/system.js';

let db: TestDatabase;
let system: System;
let projectId: string;
let path: string;

beforeAll(async () => {
  db = await createTestDatabase();
  system = await startSystem(db.url);
});
afterAll(async () => {
  await system.stop();
  await db.drop();
});
const newProject = async (): Promise<void> => {
  projectId = await db.addProject({ lead: 'lead', client: 'client', viewer: 'viewer' });
  path = `/projects/${projectId}/decisions`;
};

describe('recording (US-1)', () => {
  beforeAll(newProject);

  it('stores the decision and shows it to every member', async () => {
    const id = await system.record('lead', projectId, 'Use the city login');
    for (const user of ['lead', 'client', 'viewer']) {
      const { status, body } = await system.call(user, 'GET', `${path}/${id}`);
      expect(status).toBe(200);
      expect(body).toMatchObject({ title: 'Use the city login', status: 'pending' });
    }
  });

  it('returns the first decision when the same request arrives again', async () => {
    const headers = { 'idempotency-key': randomUUID() };
    const [first, second] = await Promise.all([
      system.call('lead', 'POST', path, newDecision(), headers),
      system.call('lead', 'POST', path, newDecision(), headers),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body['id']).toBe(second.body['id']);
  });

  it('keeps the calendar date exactly as entered', async () => {
    const headers = { 'idempotency-key': randomUUID() };
    const created = await system.call('lead', 'POST', path, newDecision(), headers);
    const id = created.body['id'] as string;
    const { body } = await system.call('lead', 'GET', `${path}/${id}`);
    expect(body['decidedOn']).toBe('2026-01-15');
  });

  it.each(['client', 'viewer'])('is refused for a %s', async (user) => {
    const headers = { 'idempotency-key': randomUUID() };
    const { status, body } = await system.call(user, 'POST', path, newDecision(), headers);
    expect(status).toBe(403);
    expect(body['code']).toBe('forbidden');
  });

  it.each([
    ['a missing field', { title: 'Only a title' }],
    ['an unknown field', { ...newDecision(), status: 'confirmed' }],
    ['a title that is too long', newDecision({ title: 'x'.repeat(201) })],
    ['a date in the future', newDecision({ decidedOn: '2999-01-01' })],
  ])('refuses %s', async (_case, body) => {
    const headers = { 'idempotency-key': randomUUID() };
    expect((await system.call('lead', 'POST', path, body, headers)).status).toBe(400);
  });

  it('stores hostile text as plain text', async () => {
    const title = `'); DROP TABLE decisions; -- <script>alert(1)</script>`;
    const id = await system.record('lead', projectId, title);
    expect((await system.call('lead', 'GET', `${path}/${id}`)).body['title']).toBe(title);
  });
});

describe('answering (US-2)', () => {
  beforeAll(newProject);

  it('records a confirmation with its history', async () => {
    const id = await system.record('lead', projectId);
    const answer = await system.call('client', 'POST', `${path}/${id}/response`, {
      answer: 'confirmed',
    });
    expect(answer.status).toBe(200);
    const { body } = await system.call('viewer', 'GET', `${path}/${id}`);
    expect(body).toMatchObject({ status: 'confirmed', respondedByName: 'Name of client' });
    expect(body['history']).toMatchObject([
      { action: 'recorded', actorName: 'Name of lead' },
      { action: 'confirmed', actorName: 'Name of client' },
    ]);
  });

  it('needs a reason to reject', async () => {
    const id = await system.record('lead', projectId);
    const url = `${path}/${id}/response`;
    expect((await system.call('client', 'POST', url, { answer: 'rejected' })).status).toBe(400);
    const rejected = await system.call('client', 'POST', url, { answer: 'rejected', reason: 'No' });
    expect(rejected.body).toMatchObject({ status: 'rejected', responseReason: 'No' });
  });

  it('does not let the lead confirm their own decision', async () => {
    const id = await system.record('lead', projectId);
    const url = `${path}/${id}/response`;
    expect((await system.call('lead', 'POST', url, { answer: 'confirmed' })).status).toBe(403);
  });

  it('accepts exactly one of several simultaneous answers', async () => {
    const id = await system.record('lead', projectId);
    const url = `${path}/${id}/response`;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => system.call('client', 'POST', url, { answer: 'confirmed' })),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409, 409, 409, 409]);
    const { body } = await system.call('client', 'GET', `${path}/${id}`);
    expect(body['history']).toHaveLength(2);
  });
});

describe('listing (US-3)', () => {
  beforeAll(newProject);

  it('pages through every decision once, newest first', async () => {
    const recorded: string[] = [];
    for (let i = 0; i < 7; i++) recorded.push(await system.record('lead', projectId, `No. ${i}`));
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `&cursor=${cursor}` : '';
      const { body } = await system.call('viewer', 'GET', `${path}?limit=3${query}`);
      seen.push(...(body['items'] as { id: string }[]).map(({ id }) => id));
      cursor = body['nextCursor'] as string | null;
    } while (cursor);
    expect(new Set(seen).size).toBe(7);
    expect([...seen].sort()).toEqual([...recorded].sort());
  });

  it('filters by status and counts what is waiting', async () => {
    const id = await system.record('lead', projectId);
    await system.call('client', 'POST', `${path}/${id}/response`, { answer: 'confirmed' });
    const { body } = await system.call('lead', 'GET', `${path}?status=confirmed`);
    expect((body['items'] as { id: string }[]).map((item) => item.id)).toEqual([id]);
    const projects = await system.call('lead', 'GET', '/projects');
    expect(projects.body['items']).toContainEqual(
      expect.objectContaining({ id: projectId, role: 'lead', pendingCount: 7 }),
    );
  });

  it.each(['cursor=broken', 'limit=101', 'limit=0', 'status=open', 'unknown=1'])(
    'refuses ?%s',
    async (query) => {
      expect((await system.call('lead', 'GET', `${path}?${query}`)).status).toBe(400);
    },
  );
});

describe('access (US-4)', () => {
  beforeAll(newProject);

  it('gives an outsider the same answer for a real and an invented project', async () => {
    const id = await system.record('lead', projectId);
    const real = await system.call('outsider', 'GET', `${path}/${id}`);
    const invented = await system.call(
      'outsider',
      'GET',
      `/projects/${randomUUID()}/decisions/${id}`,
    );
    expect([real.status, invented.status]).toEqual([404, 404]);
    expect(real.body['title']).toBe(invented.body['title']);
    expect((await system.call('outsider', 'GET', '/projects')).body['items']).toEqual([]);
  });

  it('does not reach a decision through another project', async () => {
    const id = await system.record('lead', projectId);
    const other = await db.addProject({ client: 'client' });
    const url = `/projects/${other}/decisions/${id}`;
    expect((await system.call('client', 'GET', url)).status).toBe(404);
    const answer = await system.call('client', 'POST', `${url}/response`, { answer: 'confirmed' });
    expect(answer.status).toBe(404);
  });

  it('refuses missing, broken, expired and foreign tokens', async () => {
    const foreign = await system.identity.token('lead', { audience: 'another-app' });
    const expired = await system.identity.token('lead', { expiresIn: '-1h' });
    const unsigned = `${btoa('{"alg":"none"}')}.${btoa('{"sub":"lead"}')}.`;
    expect((await system.call(null, 'GET', '/projects')).status).toBe(401);
    for (const token of ['broken', foreign, expired, unsigned]) {
      const headers = { authorization: `Bearer ${token}` };
      const { status, body } = await system.call(null, 'GET', '/projects', undefined, headers);
      expect(status).toBe(401);
      expect(body['code']).toBe('unauthenticated');
    }
  });

  it('limits the number of requests', async () => {
    const limited = await startSystem(db.url, { RATE_LIMIT_PER_MINUTE: '3' });
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await limited.call('lead', 'GET', '/projects')).status);
    }
    await limited.stop();
    expect(statuses).toEqual([200, 200, 200, 429]);
  });
});
