export interface Config {
  production: boolean;
  version: string;
  port: number;
  adminPort: number;
  logLevel: string;
  databaseUrl: string;
  oidc: { issuer: string; audience: string; clientId: string; scope: string };
  rateLimitPerMinute: number;
  trustedProxyHops: number;
  notifications: { url: string; token: string } | null;
}

type Env = Record<string, string | undefined>;

/** Reads all settings once, and reports every problem together so a deploy fails fast. */
export function loadConfig(env: Env): Config {
  const problems: string[] = [];
  const text = (name: string): string => {
    const value = env[name]?.trim();
    if (!value) problems.push(`${name} is required`);
    return value ?? '';
  };
  const integer = (name: string, fallback: number, min: number): number => {
    const value = env[name] === undefined ? fallback : Number(env[name]);
    if (!Number.isInteger(value) || value < min) {
      problems.push(`${name} must be a whole number of at least ${min}`);
    }
    return value;
  };
  const flag = (name: string): boolean => {
    const value = env[name] ?? 'false';
    if (value !== 'true' && value !== 'false') problems.push(`${name} must be true or false`);
    return value === 'true';
  };
  const production = env['NODE_ENV'] === 'production';
  const url = (name: string): string => {
    const value = text(name);
    if (!value) return value;
    if (!URL.canParse(value)) problems.push(`${name} must be a URL`);
    else if (production && !value.startsWith('https://')) {
      problems.push(`${name} must use https in production`);
    }
    return value;
  };

  const config: Config = {
    production,
    version: env['APP_VERSION'] ?? 'unknown',
    port: integer('PORT', 3000, 0),
    adminPort: integer('ADMIN_PORT', 9090, 0),
    logLevel: env['LOG_LEVEL'] ?? 'info',
    databaseUrl: text('DATABASE_URL'),
    oidc: {
      issuer: url('OIDC_ISSUER'),
      audience: text('OIDC_AUDIENCE'),
      clientId: text('OIDC_CLIENT_ID'),
      scope: text('OIDC_SCOPE'),
    },
    rateLimitPerMinute: integer('RATE_LIMIT_PER_MINUTE', 300, 1),
    trustedProxyHops: integer('TRUSTED_PROXY_HOPS', 0, 0),
    notifications: flag('NOTIFICATIONS_ENABLED')
      ? { url: url('NOTIFICATIONS_URL'), token: text('NOTIFICATIONS_TOKEN') }
      : null,
  };
  if (problems.length > 0) throw new Error(`Invalid configuration: ${problems.join('; ')}`);
  return config;
}
