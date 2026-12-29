import { randomUUID } from 'node:crypto';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import swagger from '@fastify/swagger';
import fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { DecisionService } from '../../app/decision-service.js';
import type { IdentityProvider } from '../../app/ports.js';
import type { Config } from '../../config.js';
import { registerErrorHandling } from './errors.js';
import type { Metrics } from './metrics.js';
import { registerApi } from './routes.js';

export interface AppDependencies {
  config: Config;
  logger: FastifyBaseLogger;
  service: DecisionService;
  identity: IdentityProvider;
  checkDatabase: () => Promise<void>;
  isUnavailable: (error: unknown) => boolean;
  metrics?: Metrics;
  webRoot?: string;
}

const SAFE_CORRELATION_ID = /^[\w-]{8,64}$/;

export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const { config } = deps;
  const app = fastify({
    loggerInstance: deps.logger,
    bodyLimit: 32 * 1024,
    requestTimeout: 15_000,
    // Hop 0 is the direct connection. Only our own proxies may tell us the client address.
    trustProxy: (_address, hop) => hop < config.trustedProxyHops,
    genReqId: (request) => {
      const incoming = request.headers['x-correlation-id'];
      return typeof incoming === 'string' && SAFE_CORRELATION_ID.test(incoming)
        ? incoming
        : randomUUID();
    },
    // Report unknown fields as mistakes instead of dropping them silently.
    ajv: { customOptions: { removeAdditional: false } },
  });
  registerErrorHandling(app, deps.isUnavailable);
  deps.metrics?.observe(app);
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-correlation-id', request.id);
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", new URL(config.oidc.issuer).origin],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    strictTransportSecurity: config.production,
  });
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: { title: 'Decision Log API', version: '1.0.0' },
      servers: [{ url: '/' }],
      components: {
        securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      },
      security: [{ bearer: [] }],
    },
  });

  const internal = { schema: { hide: true }, logLevel: 'warn' } as const;
  app.get('/health/live', internal, async () => ({ status: 'ok', version: config.version }));
  app.get('/health/ready', internal, async () => {
    await deps.checkDatabase();
    return { status: 'ok', version: config.version };
  });
  // Public values the browser needs before anyone is signed in.
  app.get('/config.json', internal, async () => ({
    issuer: config.oidc.issuer,
    clientId: config.oidc.clientId,
    scope: config.oidc.scope,
  }));

  await app.register(
    async (api) => {
      await api.register(rateLimit, { max: config.rateLimitPerMinute, timeWindow: '1 minute' });
      api.addHook('onSend', async (_request, reply) => {
        reply.header('cache-control', 'no-store');
      });
      registerApi(api, deps.service, deps.identity);
    },
    { prefix: '/api/v1' },
  );

  if (deps.webRoot) {
    await app.register(fastifyStatic, { root: deps.webRoot, logLevel: 'warn' });
  }
  return app;
}
