import fastify, { type FastifyInstance } from 'fastify';
import { collectDefaultMetrics, Gauge, Histogram, Registry } from 'prom-client';

interface Sources {
  outbox: () => Promise<{ pending: number; failed: number }>;
  pool: { totalCount: number; idleCount: number; waitingCount: number };
}

export interface Metrics {
  registry: Registry;
  observe(app: FastifyInstance): void;
}

/** Traffic, errors and latency come from one histogram; saturation from the pool and event loop. */
export function createMetrics(sources: Sources): Metrics {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const duration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'Request duration by route and status',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.01, 0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 1, 2, 5],
    registers: [registry],
  });
  new Gauge({
    name: 'db_pool_connections',
    help: 'Database connections by state; "waiting" above zero means the pool is full',
    labelNames: ['state'],
    registers: [registry],
    collect() {
      this.set({ state: 'in_use' }, sources.pool.totalCount - sources.pool.idleCount);
      this.set({ state: 'waiting' }, sources.pool.waitingCount);
    },
  });
  new Gauge({
    name: 'notifications',
    help: 'Saved notifications that are pending or have failed for good',
    labelNames: ['state'],
    registers: [registry],
    async collect() {
      // If the database is down, still report every other metric.
      const counts = await sources.outbox().catch(() => null);
      this.reset();
      if (!counts) return;
      this.set({ state: 'pending' }, counts.pending);
      this.set({ state: 'failed' }, counts.failed);
    },
  });
  return {
    registry,
    observe(app) {
      app.addHook('onResponse', async (request, reply) => {
        duration.observe(
          {
            method: request.method,
            // The route pattern, never the real URL: ids would create endless series.
            route: request.routeOptions.url ?? 'unknown',
            status: String(reply.statusCode),
          },
          reply.elapsedTime / 1000,
        );
      });
    },
  };
}

/** Listens on its own port, which must stay reachable from the monitoring network only. */
export function buildAdminApp(registry: Registry): FastifyInstance {
  const app = fastify({ logger: false });
  app.get('/metrics', async (_request, reply) =>
    reply.type(registry.contentType).send(await registry.metrics()),
  );
  return app;
}
