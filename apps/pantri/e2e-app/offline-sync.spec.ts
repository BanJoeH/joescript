import { expect, type Page, test } from "@playwright/test";

import { RECIPE } from "./fixtures";
import {
  clearShoppingOnServer,
  menuPath,
  newDevice,
  outboxIntents,
  recipesPath,
  removeFromMenuButton,
  serverShopping,
  waitForHydration,
} from "./helpers";

/** The Menu panel: the recipes column has its own buttons with the same names. */
const menu = (page: Page) => page.getByRole("complementary", { name: "Menu" });

/** The banner in the Menu panel (the recipes column shows its own copy). */
const offlineBanner = (page: Page) => menu(page).getByText(/^Offline — /);

/** Add an odd bit through the Menu's form. */
async function addOddBit(page: Page, name: string) {
  const input = menu(page).getByRole("textbox", { name: "Name", exact: true });
  await input.fill(name);
  await menu(page).getByRole("button", { name: "Add odd bit", exact: true }).click();
  await expect(
    menu(page).getByRole("checkbox", { name: new RegExp(`^${name}`, "i") }),
  ).toBeVisible();
  // The form clears itself on the next frame: typing before then would be wiped.
  await expect(input).toHaveValue("");
}

/**
 * Open the recipes page with the Menu beside it, ready to go offline. Starts on the Menu
 * tab: the page loads the other tab's code when it needs it, and with no service worker in
 * the dev server, a load that fails offline makes React Router reload into Chrome's offline
 * page. The installed app has that code cached.
 */
async function openReadyForOffline(page: Page) {
  await page.goto(menuPath);
  await waitForHydration(page, "Add odd bit");
  await page
    .getByRole("navigation", { name: "Pantry" })
    .getByRole("link", { name: "Recipes" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${recipesPath}$`));
  await waitForHydration(page, `Add ${RECIPE.name} to shopping`);
}

/** Wait until the page has sent every change it made, without any failing. */
async function waitForOutboxSent(page: Page) {
  await expect.poll(() => outboxIntents(page), { timeout: 30_000 }).toEqual([]);
}

test.beforeEach(clearShoppingOnServer);

test("changes made offline reach the server once the device reconnects", async ({ browser }) => {
  const device = await newDevice(browser);
  const page = await device.newPage();

  // Desktop shows the recipes and the Menu side by side, so everything below happens on
  // one page: with no service worker in the dev server, a navigation offline would fail.
  await openReadyForOffline(page);

  await device.setOffline(true);
  await expect(offlineBanner(page)).toBeVisible({ timeout: 15_000 });

  // Offline: put the recipe on the menu, tick one of its ingredients, add an odd bit.
  await page.getByRole("button", { name: `Add ${RECIPE.name} to shopping`, exact: true }).click();
  await expect(removeFromMenuButton(page)).toBeVisible();
  await menu(page)
    .getByRole("button", { name: `Show ingredients for ${RECIPE.name}` })
    .click();
  const onion = menu(page).getByRole("checkbox", { name: /^Onion/ });
  // The checkbox is visually hidden inside its row: tap the row, as a person would.
  await menu(page).getByText("Onion", { exact: true }).click();
  await expect(onion).toBeChecked();
  await addOddBit(page, "Offline lemons");

  // None of it has been sent: the banner counts the changes waiting, and the server has none.
  await expect(offlineBanner(page)).toContainText("will sync when you reconnect");
  expect((await outboxIntents(page))?.length).toBeGreaterThanOrEqual(3);
  expect(await serverShopping()).toEqual({ recipes: [], oddBits: [] });

  // Reconnect: the device notices by itself and sends everything, each change once.
  await device.setOffline(false);
  await expect(offlineBanner(page)).toHaveCount(0, { timeout: 30_000 });
  await waitForOutboxSent(page);

  const server = await serverShopping();
  expect(server.recipes.map((recipe) => recipe.name)).toEqual([RECIPE.name]);
  expect(
    server.recipes[0]?.ingredients.map(({ name, purchased }) => ({ name, purchased })),
  ).toEqual([
    { name: "red lentils", purchased: false },
    { name: "onion", purchased: true },
  ]);
  expect(server.oddBits).toEqual([{ name: "Offline lemons", purchased: 0 }]);

  // The page still shows the same, now from the server's copy.
  await expect(removeFromMenuButton(page)).toBeVisible();
  await expect(onion).toBeChecked();

  // And a device with nothing saved sees it all after a fresh load.
  const other = await newDevice(browser);
  const otherPage = await other.newPage();
  await otherPage.goto(recipesPath);
  await waitForHydration(otherPage, "Add odd bit");
  await expect(removeFromMenuButton(otherPage)).toBeVisible();
  await expect(otherPage.getByRole("checkbox", { name: /^Offline lemons/i })).toBeVisible();
  await menu(otherPage)
    .getByRole("button", { name: `Show ingredients for ${RECIPE.name}` })
    .click();
  await expect(menu(otherPage).getByRole("checkbox", { name: /^Onion/ })).toBeChecked();

  await other.close();
  await device.close();
});

test("two tabs reconnecting together send each offline change once", async ({ browser }) => {
  // One device, two tabs: they share cookies, IndexedDB and the queue of unsent changes.
  const device = await newDevice(browser);
  const first = await device.newPage();
  const second = await device.newPage();
  await openReadyForOffline(first);
  await openReadyForOffline(second);

  await device.setOffline(true);
  await expect(offlineBanner(first)).toBeVisible({ timeout: 15_000 });
  await expect(offlineBanner(second)).toBeVisible({ timeout: 15_000 });

  // Offline, in the first tab only.
  await first.getByRole("button", { name: `Add ${RECIPE.name} to shopping`, exact: true }).click();
  await expect(removeFromMenuButton(first)).toBeVisible();
  await addOddBit(first, "Two-tab limes");
  await addOddBit(first, "Two-tab basil");

  // The second tab sees the same queue in IndexedDB, so it can send them as well.
  expect((await outboxIntents(second))?.length).toBe(3);

  // Every change either tab sends. The server ignores a repeated add with the same id, so
  // only the requests show whether the tabs took turns.
  const sent: string[] = [];
  device.on("request", (request) => {
    if (request.method() !== "POST") return;
    const fields = new URLSearchParams(request.postData() ?? "");
    const intent = fields.get("intent");
    if (intent) sent.push(`${intent} ${fields.get("id") ?? ""}`);
  });

  // Both tabs come back online at the same moment, and both could send the queue.
  await device.setOffline(false);
  await waitForOutboxSent(first);
  await waitForOutboxSent(second);

  // Let any second send that slipped through land before checking.
  await first.waitForTimeout(2_000);
  expect(sent).toHaveLength(3);
  expect(new Set(sent).size).toBe(3);
  const server = await serverShopping();
  expect(server.recipes.map((recipe) => recipe.name)).toEqual([RECIPE.name]);
  expect(server.oddBits.map((bit) => bit.name).sort()).toEqual(["Two-tab basil", "Two-tab limes"]);

  // Both tabs agree with the server: one copy, not "Remove one copy of …, 2 on the list".
  for (const page of [first, second]) {
    await expect(removeFromMenuButton(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /^Remove one copy of/ })).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: /^Two-tab limes/i })).toHaveCount(1);
  }

  await device.close();
});
