/**
 * Runs Pantri for the app e2e tests: a fresh SQLite database with the migrations applied
 * and a signed-in user, pantry and recipe seeded; the fake Turso server in front of it;
 * then `react-router dev` pointed at it, with no Cloudflare remote bindings.
 *
 * Nothing here can reach a real database: the app gets the fake Turso URL and a test-only
 * auth secret, and the seeded session is only valid against this database.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { experimental_readRawConfig } from "wrangler";

import { startFakeTurso } from "./fake-turso";
import {
  APP_PORT,
  APP_URL,
  AUTH_SECRET,
  PANTRY,
  RECIPE,
  SESSION_TOKEN,
  TURSO_PORT,
  USER,
} from "./fixtures";

const appRoot = join(import.meta.dirname, "..");
const workDir = mkdtempSync(join(tmpdir(), "pantri-e2e-"));
const dbPath = join(workDir, "pantri.db");

/**
 * The worker's config, in the harness's own directory. Wrangler reads `.dev.vars` from beside
 * the config, and when that file exists it replaces the process env outright: kept beside
 * wrangler.jsonc, a developer's `.dev.vars` (real Turso URL, real auth secret) would win over
 * the settings below. Also drops what needs a Cloudflare account: routes, AI, remote R2.
 */
function writeWorkerConfig() {
  const { rawConfig } = experimental_readRawConfig({ config: join(appRoot, "wrangler.jsonc") });
  const {
    $schema: _schema,
    routes: _routes,
    ai: _ai,
    env: _env,
    ...config
  } = rawConfig as Record<string, unknown>;
  const r2Buckets = (rawConfig.r2_buckets ?? []).map((bucket) => ({ ...bucket, remote: false }));
  const path = join(workDir, "wrangler.json");
  writeFileSync(
    path,
    JSON.stringify(
      { ...config, main: join(appRoot, String(rawConfig.main)), r2_buckets: r2Buckets },
      null,
      2,
    ),
  );
  return path;
}

function migrateAndSeed() {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  const migrations = readdirSync(join(appRoot, "drizzle"))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of migrations) {
    const sql = readFileSync(join(appRoot, "drizzle", name), "utf8");
    for (const statement of sql.split("--> statement-breakpoint")) {
      if (statement.trim()) db.exec(statement);
    }
  }

  const now = Date.now();
  db.prepare(
    "insert into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 1, ?, ?)",
  ).run(USER.id, USER.name, USER.email, now, now);
  db.prepare(
    "insert into session (id, token, user_id, expires_at, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
  ).run("e2e-session", SESSION_TOKEN, USER.id, now + 7 * 24 * 60 * 60 * 1000, now, now);
  db.prepare("insert into pantries (id, name) values (?, ?)").run(PANTRY.id, PANTRY.name);
  db.prepare("insert into pantry_members (id, pantry_id, user_id) values (?, ?, ?)").run(
    "e2e-member",
    PANTRY.id,
    USER.id,
  );
  db.prepare(
    "insert into recipes (id, pantry_id, created_by_user_id, name, servings, ingredients, steps) values (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    RECIPE.id,
    PANTRY.id,
    USER.id,
    RECIPE.name,
    4,
    JSON.stringify([
      { name: "red lentils", amount: 250, unit: "g" },
      { name: "onion", amount: 1, unit: null },
    ]),
    JSON.stringify([{ order: 1, text: "Simmer everything." }]),
  );
  db.close();
}

migrateAndSeed();
const workerConfigPath = writeWorkerConfig();
const turso = await startFakeTurso(dbPath, TURSO_PORT);

const app = spawn(
  "pnpm",
  [
    "exec",
    "react-router",
    "dev",
    "--port",
    String(APP_PORT),
    "--host",
    "127.0.0.1",
    "--strictPort",
  ],
  {
    cwd: appRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      PANTRI_E2E: "1",
      PANTRI_E2E_WRANGLER_CONFIG: workerConfigPath,
      // Hand these to the worker as its env (there's no .dev.vars beside its config).
      CLOUDFLARE_INCLUDE_PROCESS_ENV: "true",
      TURSO_DATABASE_URL: `http://127.0.0.1:${TURSO_PORT}`,
      TURSO_AUTH_TOKEN: "",
      BETTER_AUTH_SECRET: AUTH_SECRET,
      BETTER_AUTH_URL: APP_URL,
      GOOGLE_CLIENT_ID: "e2e-google-client-id",
      GOOGLE_CLIENT_SECRET: "e2e-google-client-secret",
    },
  },
);

function stop() {
  app.kill("SIGTERM");
  turso.close();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
app.on("exit", (code) => {
  turso.close();
  process.exit(code ?? 0);
});
