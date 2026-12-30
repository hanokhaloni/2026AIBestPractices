import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

// Same relative path from src/adapters/postgres and from dist/adapters/postgres.
const MIGRATIONS_DIR = fileURLToPath(new URL('../../../migrations', import.meta.url));

export async function migrate(
  databaseUrl: string,
  direction: 'up' | 'down' = 'up',
): Promise<string[]> {
  const applied = await runner({
    databaseUrl,
    dir: MIGRATIONS_DIR,
    direction,
    count: direction === 'up' ? Infinity : 1,
    migrationsTable: 'schema_migrations',
    singleTransaction: true,
    log: () => undefined,
  });
  return applied.map((migration) => migration.name);
}
