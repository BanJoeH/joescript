/** Shared steps for the app e2e tests: signed-in devices, hydration, and reading saved state. */
import { type Browser, type BrowserContext, expect, type Page } from "@playwright/test";

import { APP_URL, PANTRY, RECIPE, sessionCookieValue, TURSO_PORT } from "./fixtures";

export const menuPath = `/${PANTRY.id}/shopping`;
export const recipesPath = `/${PANTRY.id}/recipes`;

/** A separate device: its own cookies and IndexedDB, signed in as the seeded user. */
export async function newDevice(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext();
  await context.addCookies([
    {
      name: "better-auth.session_token",
      value: sessionCookieValue(),
      url: APP_URL,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  // Vite's dev client reloads the page when its socket drops and a ping gets through. Offline
  // emulation drops the socket, but the ping runs in a SharedWorker that it doesn't cover, so
  // the page would reload into Chrome's offline page. Carry the socket through Playwright
  // instead, which offline emulation leaves alone: Vite's own reloads (after optimising
  // dependencies on a cold start) still arrive.
  await context.routeWebSocket(/\/\?token=/, (socket) => {
    socket.connectToServer();
  });
  return context;
}

/**
 * Wait until React has hydrated the page: until then it shows the server's render, not the
 * menu this device keeps, and buttons do nothing. Checked on a button looked up afresh each
 * time: on a cold start Vite reloads the page once it has optimised the browser's dependencies.
 */
export async function waitForHydration(page: Page, buttonName: string) {
  const button = page.getByRole("button", { name: buttonName, exact: true });
  await expect
    .poll(
      () =>
        button
          .evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps$")))
          .catch(() => false),
      { timeout: 60_000 },
    )
    .toBe(true);
  return button;
}

export async function clickWhenHydrated(page: Page, buttonName: string) {
  await (await waitForHydration(page, buttonName)).click();
}

/**
 * Read one store's record for the pantry from the app's IndexedDB (`get`), or all of the
 * pantry's records (`all`). Never creates the database, and closes its connection: an open
 * connection at another version would block the app's own open.
 */
function readOffline<T>(page: Page, store: string, mode: "get" | "all"): Promise<T | null> {
  return page.evaluate(
    ({ pantryId, store, mode }) =>
      new Promise<T | null>((resolve) => {
        const open = indexedDB.open("pantri-shopping-offline");
        open.onupgradeneeded = () => open.transaction?.abort();
        open.onerror = () => resolve(null);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains(store)) {
            db.close();
            return resolve(null);
          }
          const objects = db.transaction(store).objectStore(store);
          const request = mode === "get" ? objects.get(pantryId) : objects.getAll();
          request.onerror = () => {
            db.close();
            resolve(null);
          };
          request.onsuccess = () => {
            db.close();
            const result =
              mode === "get"
                ? request.result
                : (request.result as { pantryId: string }[]).filter(
                    (entry) => entry.pantryId === pantryId,
                  );
            resolve((result ?? null) as T | null);
          };
        };
      }),
    { pantryId: PANTRY.id, store, mode },
  );
}

/** Names on the menu this device has saved for offline use. */
export async function savedMenuNames(page: Page) {
  const snapshot = await readOffline<{ shoppingRecipes?: { name: string }[] }>(
    page,
    "snapshots",
    "get",
  );
  return (snapshot?.shoppingRecipes ?? []).map((recipe) => recipe.name);
}

/**
 * Changes this device has made but not yet sent, as `intent` or `intent:failed`; `null`
 * before the app has opened its database.
 */
export async function outboxIntents(page: Page) {
  const entries = await readOffline<{ fields: { intent?: string }; status: string }[]>(
    page,
    "outbox",
    "all",
  );
  return entries?.map((entry) =>
    entry.status === "failed" ? `${entry.fields.intent}:failed` : `${entry.fields.intent}`,
  );
}

export function removeFromMenuButton(page: Page) {
  return page.getByRole("button", { name: `Remove ${RECIPE.name} from the menu` });
}

type Row = Record<string, string | number | null>;

/**
 * Run SQL on the harness's database directly, through the fake Turso server: to read what
 * actually reached the server, and to start a test from a known state.
 */
export async function serverQuery(sql: string, args: string[] = []): Promise<Row[]> {
  const response = await fetch(`http://127.0.0.1:${TURSO_PORT}/v2/pipeline`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      baton: null,
      requests: [
        {
          type: "execute",
          stmt: { sql, args: args.map((value) => ({ type: "text", value })) },
        },
        { type: "close" },
      ],
    }),
  });
  const body = (await response.json()) as {
    results: (
      | {
          type: "ok";
          response: {
            result: {
              cols: { name: string }[];
              rows: { type: string; value?: string | number }[][];
            };
          };
        }
      | { type: "error"; error: { message: string } }
    )[];
  };
  const first = body.results[0];
  if (first?.type !== "ok") {
    throw new Error(`fake turso: ${first?.type === "error" ? first.error.message : "no result"}`);
  }
  const { cols, rows } = first.response.result;
  return rows.map((row) =>
    Object.fromEntries(cols.map((col, i) => [col.name, row[i]?.value ?? null])),
  );
}

/** Empty the pantry's menu and odd bits on the server. */
export async function clearShoppingOnServer() {
  await serverQuery("delete from shopping_recipes where pantry_id = ?", [PANTRY.id]);
  await serverQuery("delete from odd_bit_items where pantry_id = ?", [PANTRY.id]);
}

/** The menu as the server has it: live (not deleted) recipe copies and odd bits. */
export async function serverShopping() {
  const recipes = await serverQuery(
    "select name, ingredients from shopping_recipes where pantry_id = ? and deleted_at is null",
    [PANTRY.id],
  );
  const oddBits = await serverQuery(
    "select name, purchased from odd_bit_items where pantry_id = ?",
    [PANTRY.id],
  );
  return {
    recipes: recipes.map((row) => ({
      name: String(row.name),
      ingredients: JSON.parse(String(row.ingredients)) as { name: string; purchased?: boolean }[],
    })),
    oddBits: oddBits.map((row) => ({ name: String(row.name), purchased: Number(row.purchased) })),
  };
}
