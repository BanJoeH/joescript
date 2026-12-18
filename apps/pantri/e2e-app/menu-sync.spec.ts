import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

import { APP_URL, PANTRY, RECIPE, sessionCookieValue } from "./fixtures";

/** A separate device: its own cookies and IndexedDB, signed in as the seeded user. */
async function newDevice(browser: Browser): Promise<BrowserContext> {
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
  return context;
}

const menuPath = `/${PANTRY.id}/shopping`;
const recipesPath = `/${PANTRY.id}/recipes`;

/**
 * Wait until React has hydrated the page: until then it shows the server's render, not the
 * menu this device keeps, and buttons do nothing. Checked on a button looked up afresh each
 * time: on a cold start Vite reloads the page once it has optimised the browser's dependencies.
 */
async function waitForHydration(page: Page, buttonName: string) {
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

async function clickWhenHydrated(page: Page, buttonName: string) {
  await (await waitForHydration(page, buttonName)).click();
}

/**
 * Names on the menu this device has saved for offline use (IndexedDB). Never creates the
 * database, and closes its connection: an open connection at another version would block
 * the app's own open.
 */
function savedMenuNames(page: Page) {
  return page.evaluate(
    (pantryId) =>
      new Promise<string[]>((resolve) => {
        const open = indexedDB.open("pantri-shopping-offline");
        open.onupgradeneeded = () => open.transaction?.abort();
        open.onerror = () => resolve([]);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("snapshots")) {
            db.close();
            return resolve([]);
          }
          const get = db.transaction("snapshots").objectStore("snapshots").get(pantryId);
          get.onerror = () => {
            db.close();
            resolve([]);
          };
          get.onsuccess = () => {
            db.close();
            resolve(
              (get.result?.shoppingRecipes ?? []).map((recipe: { name: string }) => recipe.name),
            );
          };
        };
      }),
    PANTRY.id,
  );
}

function removeFromMenuButton(page: Page) {
  return page.getByRole("button", { name: `Remove ${RECIPE.name} from the menu` });
}

test("a recipe removed from the menu on one device is gone on another after a reload", async ({
  browser,
}) => {
  const deviceA = await newDevice(browser);
  const deviceB = await newDevice(browser);
  const a = await deviceA.newPage();
  const b = await deviceB.newPage();

  // A adds the recipe to the menu.
  await a.goto(recipesPath);
  await clickWhenHydrated(a, `Add ${RECIPE.name} to shopping`);
  await expect(removeFromMenuButton(a)).toBeVisible();

  // B sees it once A's add reaches the server, and keeps a copy of the menu on the device.
  await b.goto(menuPath);
  await expect(async () => {
    await b.reload();
    await expect(removeFromMenuButton(b)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

  // The bug needs B to have saved the menu with the recipe on it, so wait for that.
  await expect.poll(() => savedMenuNames(b), { timeout: 10_000 }).toContain(RECIPE.name);

  // A removes it.
  await a.goto(menuPath);
  await clickWhenHydrated(a, `Remove ${RECIPE.name} from the menu`);
  await expect(removeFromMenuButton(a)).toHaveCount(0);

  // The server has it removed: a device with nothing saved doesn't show it.
  const fresh = await newDevice(browser);
  const freshPage = await fresh.newPage();
  await expect(async () => {
    await freshPage.goto(menuPath);
    await expect(freshPage.getByRole("heading", { name: "Menu" })).toBeVisible();
    await expect(removeFromMenuButton(freshPage)).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await fresh.close();

  // B reloads: the recipe must be gone, not brought back from B's saved copy.
  await b.reload();
  await waitForHydration(b, "Add odd bit");
  await expect.poll(() => savedMenuNames(b), { timeout: 10_000 }).not.toContain(RECIPE.name);
  await expect(removeFromMenuButton(b)).toHaveCount(0);

  await deviceA.close();
  await deviceB.close();
});
