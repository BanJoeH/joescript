import { describe, expect, it } from "vitest";

import { createAuth, SESSION_SECONDS } from "~/lib/auth.server";
import type { LedgerEnv } from "~/lib/env.server";

const env = {
  BETTER_AUTH_URL: "http://localhost:5173",
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0000",
  GOOGLE_CLIENT_ID: "test",
  GOOGLE_CLIENT_SECRET: "test",
  TURSO_DATABASE_URL: "http://127.0.0.1:9",
} as LedgerEnv;

describe("createAuth", () => {
  it("ends a session a day after sign-in, however much it is used", () => {
    const { session } = createAuth(env).options;
    expect(SESSION_SECONDS).toBe(24 * 60 * 60);
    expect(session?.expiresIn).toBe(SESSION_SECONDS);
    expect(session?.disableSessionRefresh).toBe(true);
  });
});
