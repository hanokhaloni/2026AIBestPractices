import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FastifyBaseLogger } from 'fastify';
import { buildApp } from './adapters/http/app.js';
import { buildAdminApp, createMetrics } from './adapters/http/metrics.js';
import { OidcIdentityProvider } from './adapters/identity/oidc.js';
import { HttpNotifier } from './adapters/notifications/http-notifier.js';
import { isDatabaseUnavailable } from './adapters/postgres/availability.js';
import { PostgresDecisionStore } from './adapters/postgres/decision-store.js';
import { PostgresOutbox } from './adapters/postgres/outbox.js';
import { createPool } from './adapters/postgres/pool.js';
import { DecisionService } from './app/decision-service.js';
import { NotificationWorker } from './app/notification-worker.js';
import type { Config } from './config.js';

const WEB_ROOTS = ['./web', '../dist/web'].map((path) =>
  fileURLToPath(new URL(path, import.meta.url)),
);

export interface RunningServer {
  url: string;
  adminUrl: string;
  stop(): Promise<void>;
}

/** The one place where concrete adapters are chosen and connected. */
export async function startServer(config: Config, log: FastifyBaseLogger): Promise<RunningServer> {
  const pool = createPool(config.databaseUrl, log);
  const outbox = new PostgresOutbox(pool);
  const metrics = createMetrics({ pool, outbox: () => outbox.counts() });
  const service = new DecisionService(new PostgresDecisionStore(pool), {
    notificationsEnabled: config.notifications !== null,
  });
  const webRoot = WEB_ROOTS.find((path) => existsSync(path));
  const app = await buildApp({
    config,
    logger: log,
    service,
    identity: new OidcIdentityProvider(config.oidc),
    checkDatabase: async () => {
      await pool.query('SELECT 1');
    },
    isUnavailable: isDatabaseUnavailable,
    metrics,
    ...(webRoot ? { webRoot } : {}),
  });
  const admin = buildAdminApp(metrics.registry);
  const worker = config.notifications
    ? new NotificationWorker(outbox, new HttpNotifier(config.notifications), log)
    : null;

  const url = await app.listen({ port: config.port, host: '0.0.0.0' });
  const adminUrl = await admin.listen({ port: config.adminPort, host: '0.0.0.0' });
  worker?.start();
  log.info({ notifications: worker !== null }, 'started');

  return {
    url,
    adminUrl,
    async stop() {
      // Finish what users are waiting for first, and close the database last.
      await app.close();
      await worker?.stop();
      await admin.close();
      await pool.end();
    },
  };
}
