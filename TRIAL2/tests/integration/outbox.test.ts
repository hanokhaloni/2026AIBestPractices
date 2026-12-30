import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { PostgresOutbox } from '../../src/adapters/postgres/outbox.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

let db: TestDatabase;
let outbox: PostgresOutbox;
beforeAll(async () => {
  db = await createTestDatabase();
  outbox = new PostgresOutbox(db.pool);
});
afterAll(() => db.drop());
beforeEach(async () => {
  await db.pool.query('DELETE FROM outbox');
});

const add = async (count: number): Promise<void> => {
  for (let i = 0; i < count; i++) {
    const id = randomUUID();
    await db.pool.query('INSERT INTO outbox (id, event) VALUES ($1, $2)', [id, { id }]);
  }
};

it('never gives the same event to two workers', async () => {
  await add(20);
  const batches = await Promise.all([1, 2, 3, 4].map(() => outbox.claim(5, 30_000)));
  const ids = batches.flat().map(({ event }) => event.id);
  expect(new Set(ids).size).toBe(ids.length);
});

it('gives an event back when its worker disappears', async () => {
  await add(1);
  expect(await outbox.claim(10, 50)).toMatchObject([{ attempt: 1 }]);
  expect(await outbox.claim(10, 50)).toEqual([]);
  await new Promise((done) => setTimeout(done, 80));
  expect(await outbox.claim(10, 50)).toMatchObject([{ attempt: 2 }]);
});

it('counts events that were given up, and lets a person send them again', async () => {
  await add(2);
  const [first] = await outbox.claim(1, 30_000);
  await outbox.markFailed(first?.event.id ?? '', 'HTTP 400');
  expect(await outbox.counts()).toEqual({ pending: 1, failed: 1 });
  expect(await outbox.requeueFailed()).toBe(1);
  expect(await outbox.counts()).toEqual({ pending: 2, failed: 0 });
});
