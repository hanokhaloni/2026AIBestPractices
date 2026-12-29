import { defineConfig } from '@playwright/test';

const executablePath = process.env['CHROMIUM_PATH'];

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: Boolean(process.env['CI']),
  retries: 0, // A test that needs a retry is flaky, and must be fixed.
  use: {
    baseURL: 'http://localhost:3100',
    trace: 'retain-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    command: 'npx tsx tests/e2e/start-system.ts',
    url: 'http://localhost:3100/health/ready',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
