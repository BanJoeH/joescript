/** Fixed ids and secrets for the app e2e harness, shared by its server script and the tests. */
import { createHmac } from "node:crypto";

export const APP_PORT = 5199;
export const TURSO_PORT = 5198;
export const APP_URL = `http://127.0.0.1:${APP_PORT}`;

/** Test-only: signs session cookies for the local harness, never a real deployment. */
export const AUTH_SECRET = "pantri-e2e-only-secret-0123456789abcdef";

export const USER = { id: "e2e-user", name: "E2E Cook", email: "e2e@example.test" };
export const SESSION_TOKEN = "e2e-session-token";
export const PANTRY = { id: "e2e-pantry", name: "E2E Pantry" };
export const RECIPE = { id: "e2e-recipe", name: "Lentil soup" };

/** better-auth's session cookie: `${token}.${base64 HMAC-SHA256}`, URI-encoded. */
export function sessionCookieValue() {
  const signature = createHmac("sha256", AUTH_SECRET).update(SESSION_TOKEN).digest("base64");
  return encodeURIComponent(`${SESSION_TOKEN}.${signature}`);
}
