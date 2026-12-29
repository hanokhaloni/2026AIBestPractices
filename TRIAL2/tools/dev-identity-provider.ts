import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { DEV_USERS } from './dev-users.js';
import { listen, readBody } from './listen.js';

interface Options {
  port?: number;
  audience?: string;
}

export interface DevIdentityProvider {
  issuer: string;
  token(userId: string, overrides?: { audience?: string; expiresIn?: string }): Promise<string>;
  close(): Promise<void>;
}

/**
 * Stand-in for the organisation's identity provider. It signs in anyone without a
 * password, so it must never run outside development and tests.
 */
export async function startDevIdentityProvider(
  options: Options = {},
): Promise<DevIdentityProvider> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('The development identity provider must not run in production');
  }
  const audience = options.audience ?? 'decision-log';
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: randomUUID(), alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { userId: string; challenge: string; redirectUri: string }>();
  let issuer = '';

  const token: DevIdentityProvider['token'] = (userId, overrides = {}) =>
    new SignJWT({})
      .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
      .setIssuer(issuer)
      .setAudience(overrides.audience ?? audience)
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(overrides.expiresIn ?? '1h')
      .sign(privateKey);

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const url = new URL(request.url ?? '/', issuer);
    response.setHeader('access-control-allow-origin', '*');
    const json = (status: number, body: object): void => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    switch (url.pathname) {
      case '/.well-known/openid-configuration':
        return json(200, {
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/keys`,
        });
      case '/keys':
        return json(200, { keys: [jwk] });
      case '/authorize': {
        const userId = url.searchParams.get('user');
        const redirectUri = url.searchParams.get('redirect_uri') ?? '';
        if (!userId) {
          response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
          response.end(userPicker(url.searchParams));
          return;
        }
        // Local addresses only, so this page cannot be used to redirect anywhere else.
        if (new URL(redirectUri).hostname !== 'localhost') {
          return json(400, { error: 'invalid_request' });
        }
        const code = randomUUID();
        const challenge = url.searchParams.get('code_challenge') ?? '';
        codes.set(code, { userId, challenge, redirectUri });
        const target = new URL(redirectUri);
        target.searchParams.set('code', code);
        target.searchParams.set('state', url.searchParams.get('state') ?? '');
        response.writeHead(302, { location: target.href });
        response.end();
        return;
      }
      case '/token': {
        const form = new URLSearchParams(await readBody(request));
        const code = form.get('code') ?? '';
        const grant = codes.get(code);
        codes.delete(code);
        const challenge = createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url');
        if (grant?.challenge !== challenge || grant.redirectUri !== form.get('redirect_uri')) {
          return json(400, { error: 'invalid_grant' });
        }
        return json(200, {
          access_token: await token(grant.userId),
          token_type: 'Bearer',
          expires_in: 3600,
        });
      }
      default:
        return json(404, { error: 'not_found' });
    }
  };

  const server = await listen((request, response) => {
    handle(request, response).catch(() => {
      response.writeHead(400).end();
    });
  }, options.port ?? 0);
  issuer = server.url;
  return { issuer, token, close: server.close };
}

function userPicker(params: URLSearchParams): string {
  const links = Object.entries(DEV_USERS).map(([id, name]) => {
    const query = new URLSearchParams(params);
    query.set('user', id);
    return `<p><a href="/authorize?${query.toString().replaceAll('&', '&amp;')}">${name}</a></p>`;
  });
  return `<!doctype html><html lang="en"><title>Development sign-in</title>
<body style="font:18px system-ui;max-width:30rem;margin:4rem auto">
<h1>Development sign-in</h1><p>No passwords. Choose who to be:</p>${links.join('')}</body></html>`;
}
