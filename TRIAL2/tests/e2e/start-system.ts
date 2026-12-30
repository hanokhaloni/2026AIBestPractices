import { DEV_USERS } from '../../tools/dev-users.js';
import { createTestDatabase } from '../support/database.js';
import { startSystem } from '../support/system.js';

const db = await createTestDatabase();
const projectId = await db.addProject({
  'dana-lead': 'lead',
  'omer-client': 'client',
  'noa-viewer': 'viewer',
});
await db.pool.query(`UPDATE projects SET name = 'City library app' WHERE id = $1`, [projectId]);
for (const [id, name] of Object.entries(DEV_USERS)) {
  await db.pool.query('UPDATE project_members SET display_name = $2 WHERE user_id = $1', [
    id,
    name,
  ]);
}
const system = await startSystem(db.url, { PORT: '3100' });

process.once('SIGTERM', () => {
  void system.stop().then(() => db.drop());
});
