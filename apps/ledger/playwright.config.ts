import { defineConfig, devices } from "@playwright/test";

const PORT = 4179;

/**
 * Signed-out smoke tests against the production build (`vite preview`), so the
 * real CSP and security headers are exercised. Dummy env vars are passed via
 * process.env; no request reaches Turso because nobody is signed in.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Desktop Chrome"],
    // CI uses the Chrome already on the GitHub runner, so it skips downloading a browser and its system packages.
    channel: process.env.CI ? "chrome" : undefined,
  },
  webServer: {
    command: `pnpm run build && pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      CLOUDFLARE_INCLUDE_PROCESS_ENV: "true",
      TURSO_DATABASE_URL: "http://127.0.0.1:9",
      BETTER_AUTH_SECRET: "e2e-only-secret-not-used-anywhere-else-0000",
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      GOOGLE_CLIENT_ID: "e2e",
      GOOGLE_CLIENT_SECRET: "e2e",
      ENFORCE_ACCESS: "false",
      LEDGER_ENCRYPTION_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    },
  },
});
