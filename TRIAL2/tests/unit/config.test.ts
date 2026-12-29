import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

const valid = {
  DATABASE_URL: 'postgres://localhost/db',
  OIDC_ISSUER: 'https://login.example.com',
  OIDC_AUDIENCE: 'decision-log',
  OIDC_CLIENT_ID: 'web',
  OIDC_SCOPE: 'openid',
};

describe('loadConfig', () => {
  it('keeps notifications off unless they are switched on', () => {
    expect(loadConfig(valid).notifications).toBeNull();
  });

  it('reports every problem at once', () => {
    const load = () => loadConfig({ PORT: 'abc', NOTIFICATIONS_ENABLED: 'yes' });
    expect(load).toThrow(/PORT.*NOTIFICATIONS_ENABLED|NOTIFICATIONS_ENABLED.*PORT/);
    expect(load).toThrow(/DATABASE_URL is required/);
  });

  it('needs an address and a token when notifications are on', () => {
    const load = () => loadConfig({ ...valid, NOTIFICATIONS_ENABLED: 'true' });
    expect(load).toThrow(/NOTIFICATIONS_URL is required; NOTIFICATIONS_TOKEN is required/);
  });

  it('refuses unencrypted addresses in production only', () => {
    const plain = { ...valid, OIDC_ISSUER: 'http://localhost:4000' };
    expect(() => loadConfig(plain)).not.toThrow();
    expect(() => loadConfig({ ...plain, NODE_ENV: 'production' })).toThrow(/must use https/);
  });

  it('refuses an address that is not a URL', () => {
    expect(() => loadConfig({ ...valid, OIDC_ISSUER: 'login' })).toThrow(/must be a URL/);
  });
});
