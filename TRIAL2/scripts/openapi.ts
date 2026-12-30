import pino from 'pino';
import { format } from 'prettier';
import { buildApp } from '../src/adapters/http/app.js';
import { DecisionService } from '../src/app/decision-service.js';
import type { DecisionStore } from '../src/app/ports.js';
import { loadConfig } from '../src/config.js';

/** The contract comes from the same schemas that validate real requests, so it cannot drift. */
export async function generateOpenApi(): Promise<string> {
  const app = await buildApp({
    config: loadConfig({
      DATABASE_URL: 'unused',
      OIDC_ISSUER: 'http://localhost',
      OIDC_AUDIENCE: 'unused',
      OIDC_CLIENT_ID: 'unused',
      OIDC_SCOPE: 'unused',
    }),
    logger: pino({ level: 'silent' }),
    // Only the route schemas are read; no request is ever handled.
    service: new DecisionService({} as DecisionStore, { notificationsEnabled: false }),
    identity: { verify: () => Promise.reject(new Error('unused')) },
    checkDatabase: () => Promise.resolve(),
    isUnavailable: () => false,
  });
  await app.ready();
  const document = JSON.stringify(app.swagger());
  await app.close();
  return format(document, { parser: 'json', printWidth: 100 });
}
