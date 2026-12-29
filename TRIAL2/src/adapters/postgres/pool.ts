import pg from 'pg';
import type { Logger } from '../../app/ports.js';

// Return DATE as the plain YYYY-MM-DD string; a JS Date would shift it by timezone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export const POOL_SIZE = 10;

export function createPool(connectionString: string, log: Logger): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    max: POOL_SIZE,
    connectionTimeoutMillis: 2_000,
    statement_timeout: 5_000,
    // Client side limit, for when the server stops answering altogether.
    query_timeout: 6_000,
    application_name: 'decision-log',
  });
  // Without a listener, a lost idle connection would crash the process.
  pool.on('error', (error) => log.warn({ err: error }, 'idle database connection lost'));
  return pool;
}
