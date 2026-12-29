import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { migrate } from '../../src/adapters/postgres/migrate.js';
import { createPool } from '../../src/adapters/postgres/pool.js';
import type { Role } from '../../src/domain/decision.js';

const ADMIN_URL =
  process.env['TEST_DATABASE_URL'] ??
  'postgres://decisionlog:local-only@localhost:5432/decisionlog';

export const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };

export interface TestDatabase {
  url: string;
  pool: pg.Pool;
  addProject(members: Record<string, Role>): Promise<string>;
  drop(): Promise<void>;
}

/** A new, empty database per test file, so files can run side by side. */
export async function createTestDatabase(
  options: { migrated?: boolean } = {},
): Promise<TestDatabase> {
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = async (sql: string): Promise<void> => {
    const client = new pg.Client({ connectionString: ADMIN_URL });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  };
  await admin(`CREATE DATABASE ${name}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  if (options.migrated ?? true) await migrate(url.href);
  const pool = createPool(url.href, silent);
  return {
    url: url.href,
    pool,
    async addProject(members) {
      const id = randomUUID();
      await pool.query('INSERT INTO projects (id, name) VALUES ($1, $2)', [id, `Project ${id}`]);
      for (const [userId, role] of Object.entries(members)) {
        await pool.query('INSERT INTO project_members VALUES ($1, $2, $3, $4)', [
          id,
          userId,
          `Name of ${userId}`,
          role,
        ]);
      }
      return id;
    },
    async drop() {
      await pool.end();
      await admin(`DROP DATABASE ${name} WITH (FORCE)`);
    },
  };
}
