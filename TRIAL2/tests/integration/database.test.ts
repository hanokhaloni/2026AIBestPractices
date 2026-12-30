import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../src/adapters/postgres/migrate.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase({ migrated: false });
});
afterAll(() => db.drop());

describe('migrations', () => {
  it('go up, down and up again, and do nothing when repeated', async () => {
    expect(await migrate(db.url, 'up')).toEqual(['001_initial']);
    expect(await migrate(db.url, 'up')).toEqual([]);
    expect(await migrate(db.url, 'down')).toEqual(['001_initial']);
    expect(await migrate(db.url, 'up')).toEqual(['001_initial']);
  });

  it.each(['UPDATE audit_events SET actor_name = $$x$$', 'DELETE FROM audit_events'])(
    'protect the audit log from: %s',
    async (sql) => {
      await expect(db.pool.query(sql)).rejects.toThrow(/append-only/);
    },
  );
});
