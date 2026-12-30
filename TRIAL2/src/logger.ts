import pino from 'pino';

export function createLogger(level: string, version: string): pino.Logger {
  return pino({
    level,
    base: { service: 'decision-log', version },
    timestamp: pino.stdTimeFunctions.isoTime,
    // Safety net: nothing should log these, and if something does they are removed.
    redact: ['req.headers.authorization', 'headers.authorization', 'token', '*.token'],
  });
}
