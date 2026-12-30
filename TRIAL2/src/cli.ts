import { randomUUID } from 'node:crypto';
import { migrate } from './adapters/postgres/migrate.js';
import { PostgresOutbox } from './adapters/postgres/outbox.js';
import { createPool } from './adapters/postgres/pool.js';
import { createLogger } from './logger.js';

const USAGE = `Commands:
  migrate up | down                                 apply all migrations, or undo the last one
  project add <name>                                create a project and print its id
  member set <projectId> <userId> <name> <role>     add or change a member (lead, client, viewer)
  member remove <projectId> <userId>                remove a member
  notifications requeue                             retry notifications that gave up`;

const databaseUrl = process.env['DATABASE_URL'];
if (!databaseUrl) throw new Error('DATABASE_URL is required');

const log = createLogger('info', process.env['APP_VERSION'] ?? 'unknown');
const pool = createPool(databaseUrl, log);
const [area, action, ...args] = process.argv.slice(2);

try {
  switch (`${area} ${action}`) {
    case 'migrate up':
    case 'migrate down': {
      const applied = await migrate(databaseUrl, action === 'up' ? 'up' : 'down');
      console.log(applied.length ? `${action}: ${applied.join(', ')}` : 'Nothing to do');
      break;
    }
    case 'project add': {
      const [name] = take(1);
      const id = randomUUID();
      await pool.query('INSERT INTO projects (id, name) VALUES ($1, $2)', [id, name]);
      console.log(id);
      break;
    }
    case 'member set': {
      await pool.query(
        `INSERT INTO project_members (project_id, user_id, display_name, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (project_id, user_id)
         DO UPDATE SET display_name = excluded.display_name, role = excluded.role`,
        take(4),
      );
      console.log('Saved');
      break;
    }
    case 'member remove': {
      const result = await pool.query(
        'DELETE FROM project_members WHERE project_id = $1 AND user_id = $2',
        take(2),
      );
      console.log(result.rowCount ? 'Removed' : 'No such member');
      break;
    }
    case 'notifications requeue':
      console.log(`Requeued ${await new PostgresOutbox(pool).requeueFailed()}`);
      break;
    default:
      console.error(USAGE);
      process.exitCode = 2;
  }
  // Access changes are security events, so leave a trace in the central log.
  if (area === 'member' && !process.exitCode) {
    log.info({ audit: true, action, projectId: args[0], userId: args[1] }, 'membership changed');
  }
} finally {
  await pool.end();
}

function take(count: number): string[] {
  if (args.length !== count) throw new Error(`Expected ${count} argument(s).\n${USAGE}`);
  return args;
}
