import { readFileSync } from 'node:fs';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import type { NotificationEvent } from '../src/app/ports.js';
import { listen, readBody } from './listen.js';

/** How the real service can behave, including badly. */
export type SimulatorMode = 'ok' | 'error' | 'refuse' | 'slow' | 'garbage';

export interface NotificationSimulator {
  url: string;
  mode: SimulatorMode;
  /** Accepted events, without repeats. */
  received: NotificationEvent[];
  requests: number;
  close(): Promise<void>;
}

const schema = JSON.parse(
  readFileSync(new URL('../contracts/notification-event.schema.json', import.meta.url), 'utf8'),
) as object;

export async function startNotificationSimulator(
  options: { port?: number; token?: string; mode?: SimulatorMode } = {},
): Promise<NotificationSimulator> {
  const ajv = new Ajv();
  addFormats.default(ajv);
  const isValid = ajv.compile<NotificationEvent>(schema);
  const token = options.token ?? 'local-only-token';

  const server = await listen((request, response) => {
    const reply = (status: number, body: object): void => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    const handle = async (): Promise<void> => {
      const body = await readBody(request);
      simulator.requests += 1;
      if (simulator.mode === 'error') return reply(500, { error: 'internal' });
      if (simulator.mode === 'refuse') return reply(400, { error: 'refused' });
      if (simulator.mode === 'garbage') {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end('<h1>Welcome to the proxy</h1>');
        return;
      }
      if (simulator.mode === 'slow') await new Promise((done) => setTimeout(done, 10_000).unref());
      if (request.headers.authorization !== `Bearer ${token}`) return reply(401, {});
      const event: unknown = JSON.parse(body);
      if (!isValid(event)) return reply(422, { errors: isValid.errors });
      if (request.headers['idempotency-key'] !== event.id) return reply(422, {});
      if (!simulator.received.some(({ id }) => id === event.id)) simulator.received.push(event);
      return reply(202, { accepted: true });
    };
    handle().catch(() => reply(400, { error: 'unreadable' }));
  }, options.port ?? 0);

  const simulator: NotificationSimulator = {
    url: `${server.url}/events`,
    mode: options.mode ?? 'ok',
    received: [],
    requests: 0,
    close: server.close,
  };
  return simulator;
}
