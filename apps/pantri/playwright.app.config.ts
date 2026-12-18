import { defineConfig, devices } from "@playwright/test";

import { APP_URL } from "./e2e-app/fixtures";

/**
 * Pantri itself, end to end: `react-router dev` on a fresh local database behind a fake
 * Turso server, with a seeded signed-in user (e2e-app/serve.ts). For behaviour that needs
 * the real server and more than one browser, like syncing between devices.
 */
export default defineConfig({
  testDir: "./e2e-app",
  // One app and one database: tests share both, so they run one at a time.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // A cold start includes Vite optimising dependencies on the first page loads.
  timeout: 120_000,
  globalSetup: "./e2e-app/warm-up.ts",
  use: {
    baseURL: APP_URL,
    ...devices["Desktop Chrome"],
    channel: process.env.CI ? "chrome" : undefined,
  },
  webServer: {
    command: "pnpm exec tsx e2e-app/serve.ts",
    url: `${APP_URL}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
