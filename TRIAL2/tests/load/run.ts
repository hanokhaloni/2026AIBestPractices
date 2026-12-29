import { randomUUID } from 'node:crypto';
import autocannon from 'autocannon';
import pg from 'pg';
import { newDecision } from '../support/builders.js';
import { createTestDatabase } from '../support/database.js';
import { startSystem } from '../support/system.js';

// Targets from docs/01-requirements.md. We load twice the expected peak of 50 requests a second.
const RATE = 100;
const SECONDS = Number(process.env['LOAD_SECONDS'] ?? 30);
const ROWS = 100_000;
const MAX_P97_5_MS = 300; // Stricter than the agreed 95%, because autocannon reports 97.5%.

const db = await createTestDatabase();
const projectId = await db.addProject({ lead: 'lead' });
console.log(`Creating ${ROWS} decisions...`);
// Its own connection, because the application's pool rightly stops slow statements.
const loader = new pg.Client({ connectionString: db.url });
await loader.connect();
await loader.query(
  `INSERT INTO decisions (id, project_id, title, detail, impact, decided_on, status, recorded_by,
                          recorded_by_name, recorded_at, request_id,
                          responded_by, responded_by_name, responded_at)
   SELECT gen_random_uuid(), $1, 'Decision ' || n, repeat('Detail ', 40), 'None', '2026-01-15',
          CASE WHEN answered THEN 'confirmed' ELSE 'pending' END,
          'lead', 'Lead', now() - n * interval '1 minute', gen_random_uuid(),
          CASE WHEN answered THEN 'client' END,
          CASE WHEN answered THEN 'Client' END,
          CASE WHEN answered THEN now() END
     FROM (SELECT n, n % 10 <> 0 AS answered FROM generate_series(1, ${ROWS}) AS n) AS numbers`,
  [projectId],
);
await loader.query('VACUUM ANALYZE decisions');
await loader.end();

const system = await startSystem(db.url, { LOG_LEVEL: 'warn' });
const path = `/api/v1/projects/${projectId}/decisions`;
const authorization = `Bearer ${await system.identity.token('lead')}`;
const get = (url: string): autocannon.Request => ({
  method: 'GET',
  path: url,
  headers: { authorization },
});

// About one write for every nine reads, like real use.
const result = await autocannon({
  url: system.server.url,
  connections: 20,
  overallRate: RATE,
  duration: SECONDS,
  requests: [
    ...Array.from({ length: 3 }, () => [
      get(path),
      get(`${path}?status=pending&limit=50`),
      get('/api/v1/projects'),
    ]).flat(),
    {
      method: 'POST',
      path,
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify(newDecision()),
      setupRequest: (request) => ({
        ...request,
        headers: { ...request.headers, 'idempotency-key': randomUUID() },
      }),
    },
  ],
});
await system.stop();
await db.drop();

const failures = result.non2xx + result.errors + result.timeouts;
console.table({
  'Requests per second': result.requests.average,
  'Median (ms)': result.latency.p50,
  '97.5% (ms)': result.latency.p97_5,
  'Slowest (ms)': result.latency.max,
  Failures: failures,
});
const enoughLoad = result.requests.average >= RATE * 0.95;
if (failures > 0 || result.latency.p97_5 > MAX_P97_5_MS || !enoughLoad) {
  console.error('Load targets were missed');
  process.exitCode = 1;
}
