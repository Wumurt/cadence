const { defineConfig, devices } = require('@playwright/test');
const { join } = require('node:path');

const port = Number(process.env.CADENCE_TEST_PORT || 4175);
const origin = `http://127.0.0.1:${port}`;
const baseURL = `${origin}/cadence/`;

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.cjs',
  workers: 1,
  reporter: 'line',
  timeout: 25000,
  outputDir: join(process.env.CADENCE_TEST_ARTIFACTS || 'test-results', 'playwright'),
  use: { baseURL, actionTimeout: 5000 },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node scripts/serve.mjs',
    env: { CADENCE_PORT: String(port), CADENCE_BASE: '/cadence/' },
    url: baseURL,
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 },
  },
});
