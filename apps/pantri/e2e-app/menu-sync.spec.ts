import { expect, test } from "@playwright/test";

import { RECIPE } from "./fixtures";
import {
  clearShoppingOnServer,
  clickWhenHydrated,
  menuPath,
  newDevice,
  recipesPath,
  removeFromMenuButton,
  savedMenuNames,
  waitForHydration,
} from "./helpers";

test.beforeEach(clearShoppingOnServer);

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
