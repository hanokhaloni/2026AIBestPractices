import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { IdentityProvider, User } from '../../app/ports.js';
import { DomainError } from '../../domain/errors.js';

interface Options {
  issuer: string;
  audience: string;
  timeoutMs?: number;
}

/** Checks access tokens from any OpenID Connect provider, such as Entra ID. */
export class OidcIdentityProvider implements IdentityProvider {
  #keys: JWTVerifyGetKey | undefined;

  constructor(private readonly options: Options) {}

  async verify(token: string): Promise<User> {
    const keys = await this.#getKeys();
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer: this.options.issuer,
        audience: this.options.audience,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'sub'],
        clockTolerance: 30,
      });
      if (!payload.sub) throw new DomainError('unauthenticated', 'Please sign in again.');
      return { id: payload.sub };
    } catch (error) {
      if (isTokenProblem(error)) {
        throw new DomainError('unauthenticated', 'Please sign in again.', { cause: error });
      }
      throw unavailable(error);
    }
  }

  /** Loaded on first use, so the service can start while the provider is down. */
  async #getKeys(): Promise<JWTVerifyGetKey> {
    if (this.#keys) return this.#keys;
    const timeoutMs = this.options.timeoutMs ?? 3_000;
    try {
      const response = await fetch(`${this.options.issuer}/.well-known/openid-configuration`, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`Discovery returned HTTP ${response.status}`);
      const metadata = (await response.json()) as { issuer?: unknown; jwks_uri?: unknown };
      if (metadata.issuer !== this.options.issuer || typeof metadata.jwks_uri !== 'string') {
        throw new Error('Discovery document does not match the configured issuer');
      }
      this.#keys = createRemoteJWKSet(new URL(metadata.jwks_uri), { timeoutDuration: timeoutMs });
      return this.#keys;
    } catch (error) {
      throw unavailable(error);
    }
  }
}

function isTokenProblem(error: unknown): boolean {
  if (error instanceof DomainError) return true;
  // Fetching keys can also raise a generic JOSEError or a timeout; those are not the user's fault.
  return (
    error instanceof errors.JOSEError &&
    error.code !== 'ERR_JOSE_GENERIC' &&
    !(error instanceof errors.JWKSTimeout) &&
    !(error instanceof errors.JWKSInvalid)
  );
}

function unavailable(cause: unknown): DomainError {
  return new DomainError('unavailable', 'Sign-in is temporarily unavailable. Try again shortly.', {
    cause,
  });
}
