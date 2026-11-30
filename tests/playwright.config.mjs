import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'demo.spec.mjs',
  fullyParallel: true,
  use: {
    ...devices['iPhone 13'],
    defaultBrowserType: 'chromium',
    baseURL: 'http://localhost:8081',
    channel: process.env.INBOXPILOT_TEST_BROWSER || undefined,
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: {
    command: 'npm run web -- --port 8081 --localhost',
    url: 'http://localhost:8081',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
