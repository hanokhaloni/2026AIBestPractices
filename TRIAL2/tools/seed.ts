import pg from 'pg';
import { DEV_USERS } from './dev-users.js';

/** Fills an empty development database with an invented project. Safe to repeat. */
if (process.env['NODE_ENV'] === 'production') throw new Error('Never seed production');

const PROJECT = '11111111-1111-4111-8111-111111111111';
const DECISION = '22222222-2222-4222-8222-222222222222';

const pool = new pg.Pool({ connectionString: process.env['DATABASE_URL'] });
await pool.query('INSERT INTO projects (id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
  PROJECT,
  'City library app (example)',
]);
for (const [userId, role] of [
  ['dana-lead', 'lead'],
  ['omer-client', 'client'],
  ['noa-viewer', 'viewer'],
] as const) {
  await pool.query('INSERT INTO project_members VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [
    PROJECT,
    userId,
    DEV_USERS[userId],
    role,
  ]);
}
const inserted = await pool.query(
  `INSERT INTO decisions (id, project_id, title, detail, impact, decided_on, recorded_by,
                          recorded_by_name, recorded_at, request_id)
   VALUES ($1, $2, 'Launch without PDF export',
           'Reports are shown on screen only. PDF export moves to phase two.',
           'Removes about four working days from phase one.',
           current_date - 1, 'dana-lead', $3, now(), $1)
   ON CONFLICT DO NOTHING`,
  [DECISION, PROJECT, DEV_USERS['dana-lead']],
);
if (inserted.rowCount) {
  await pool.query(
    `INSERT INTO audit_events (decision_id, action, actor_id, actor_name, at)
     VALUES ($1, 'recorded', 'dana-lead', $2, now())`,
    [DECISION, DEV_USERS['dana-lead']],
  );
}
await pool.end();
console.log('Example project is ready');
