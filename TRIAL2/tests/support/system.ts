import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { loadConfig } from '../../src/config.js';
import { startServer, type RunningServer } from '../../src/server.js';
import {
  startDevIdentityProvider,
  type DevIdentityProvider,
} from '../../tools/dev-identity-provider.js';
import { newDecision } from './builders.js';

export interface System {
  server: RunningServer;
  identity: DevIdentityProvider;
  logs: string[];
  /** Calls the API as a user. Pass null to send no token. */
  call(
    userId: string | null,
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<{ status: number; headers: Headers; body: Record<string, unknown> }>;
  record(userId: string, projectId: string, title?: string): Promise<string>;
  stop(): Promise<void>;
}

/** Starts the real server, over real HTTP, against a real database. */
export async function startSystem(
  databaseUrl: string,
  env: Record<string, string> = {},
): Promise<System> {
  const identity = await startDevIdentityProvider();
  const logs: string[] = [];
  const config = loadConfig({
    PORT: '0',
    ADMIN_PORT: '0',
    DATABASE_URL: databaseUrl,
    OIDC_ISSUER: identity.issuer,
    OIDC_AUDIENCE: 'decision-log',
    OIDC_CLIENT_ID: 'web',
    OIDC_SCOPE: 'openid',
    RATE_LIMIT_PER_MINUTE: '100000',
    ...env,
  });
  const server = await startServer(
    config,
    pino({ level: 'info' }, { write: (line) => logs.push(line) }),
  );

  const call: System['call'] = async (userId, method, path, body, headers = {}) => {
    const response = await fetch(`${server.url}/api/v1${path}`, {
      method,
      headers: {
        ...(userId ? { authorization: `Bearer ${await identity.token(userId)}` } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return {
      status: response.status,
      headers: response.headers,
      body: (await response.json()) as Record<string, unknown>,
    };
  };

  return {
    server,
    identity,
    logs,
    call,
    async record(userId, projectId, title = 'A decision') {
      const result = await call(
        userId,
        'POST',
        `/projects/${projectId}/decisions`,
        newDecision({ title }),
        { 'idempotency-key': randomUUID() },
      );
      if (result.status !== 201)
        throw new Error(`Recording failed: ${JSON.stringify(result.body)}`);
      return result.body['id'] as string;
    },
    async stop() {
      await server.stop();
      await identity.close();
    },
  };
}
