import { expect, type Page, test } from "@playwright/test";

import { PANTRY, USER } from "./fixtures";
import {
  clearShoppingOnServer,
  clickWhenHydrated,
  menuPath,
  newDevice,
  serverQuery,
  waitForHydration as waitForHydrationOf,
} from "./helpers";

const USUAL_SUSPECTS = "e2e-usual-suspects";
const SCREENSHOTS = process.env.PANTRI_E2E_SCREENSHOTS;

async function serverRegulars() {
  const rows = await serverQuery(
    "select name, frequency, status from regular_items where pantry_id = ? order by created_at",
    [PANTRY.id],
  );
  return Object.fromEntries(rows.map((row) => [String(row.name), String(row.status)]));
}

/**
 * Expand Regulars. Tapped again if needed: just after load the Menu swaps into its swipeable
 * layout, which starts rows closed.
 */
async function openRegulars(page: Page) {
  await waitForHydrationOf(page, "Show regulars");
  await expect(page.getByRole("button", { name: "Show regulars" })).toBeEnabled();
  await expect(async () => {
    const show = page.getByRole("button", { name: "Show regulars" });
    if (await show.isVisible()) await show.click();
    await expect(page.getByRole("button", { name: "Hide regulars" })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 20_000 });
}

async function shot(page: Page, name: string) {
  if (SCREENSHOTS) await page.screenshot({ path: `${SCREENSHOTS}/${name}.png`, fullPage: true });
}

test.beforeEach(async () => {
  await clearShoppingOnServer();
  await serverQuery("delete from regular_items where pantry_id = ?", [PANTRY.id]);
  await serverQuery("update pantries set regulars_fresh_start_at = null where id = ?", [PANTRY.id]);
  await serverQuery("delete from recipes where id = ?", [USUAL_SUSPECTS]);
  await serverQuery(
    "insert into recipes (id, pantry_id, created_by_user_id, name, pinned, ingredients) values (?, ?, ?, 'Usual suspects', 1, ?)",
    [
      USUAL_SUSPECTS,
      PANTRY.id,
      USER.id,
      JSON.stringify([
        { name: "Milk", amount: null, unit: null },
        { name: "Bread", amount: null, unit: null },
        { name: "Dishwasher tablets", amount: null, unit: null },
      ]),
    ],
  );
});

test("regulars: copied from Usual suspects, ticked off, shopped, then unticked for next time", async ({
  browser,
}) => {
  const device = await newDevice(browser);
  const page = await device.newPage();
  await page.setViewportSize({ width: 390, height: 844 });

  // Empty Regulars offers to copy the pinned recipe.
  await page.goto(menuPath);
  await waitForHydrationOf(page, "Copy items from Usual suspects");
  await shot(page, "1-menu-empty");
  await clickWhenHydrated(page, "Copy items from Usual suspects");
  await expect
    .poll(serverRegulars, { timeout: 20_000 })
    .toEqual({ Milk: "needed", Bread: "needed", "Dishwasher tablets": "needed" });

  // The copy is made on the server: it shows once the page hears about it, and the card
  // stays open for it rather than closing as the items arrive.
  await expect(page.getByRole("button", { name: "Options for Dishwasher tablets" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByRole("button", { name: "Hide regulars" }).getByText("3 to buy"),
  ).toBeVisible();

  // The monthly thing goes on the Sometimes shelf; bread isn't needed this week.
  await page.getByRole("button", { name: "Options for Dishwasher tablets" }).click();
  await page.getByRole("menuitem", { name: "Move to Sometimes" }).click();
  await expect(
    page.getByRole("button", { name: "Add Dishwasher tablets to this shop" }),
  ).toBeVisible();
  await page.getByText("Bread", { exact: true }).click();
  await expect(
    page
      .getByRole("button", { name: "Show regulars" })
      .or(page.getByRole("button", { name: "Hide regulars" }))
      .getByText("1 to buy"),
  ).toBeVisible();
  await expect
    .poll(serverRegulars, { timeout: 20_000 })
    .toEqual({ Milk: "needed", Bread: "bought", "Dishwasher tablets": "maybe" });
  await shot(page, "2-menu-regulars");

  // In the shop: milk to buy, like any other line. The shelf isn't there.
  await page
    .getByRole("link", { name: /Start shopping · 1 to buy/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "In the shop" })).toBeVisible();
  await expect(page.getByText("Milk", { exact: true })).toBeVisible();
  await expect(page.getByText("Dishwasher tablets", { exact: true })).toHaveCount(0);
  await shot(page, "3-in-the-shop");
  await page.getByText("Milk", { exact: true }).click();
  await expect.poll(serverRegulars, { timeout: 20_000 }).toMatchObject({ Milk: "bought" });

  // Back on the Menu: everything ticked, and ↺ unticks them for the next shop.
  await page.goto(menuPath);
  await openRegulars(page);
  await expect(page.getByText("Got it (2)")).toBeVisible();
  await shot(page, "4-menu-got-it");
  await page.getByRole("button", { name: "Re-add all 2 checked ingredients" }).click();
  await expect(page.getByText("Ready for the next shop.")).toBeVisible();
  await expect
    .poll(serverRegulars, { timeout: 20_000 })
    .toEqual({ Milk: "needed", Bread: "needed", "Dishwasher tablets": "maybe" });
  await expect(
    page
      .getByRole("button", { name: "Show regulars" })
      .or(page.getByRole("button", { name: "Hide regulars" }))
      .getByText("2 to buy"),
  ).toBeVisible();
  await shot(page, "5-menu-unticked");

  // The last item's menu opens below the card's edge: Remove must still be reachable.
  await page.getByRole("button", { name: "Options for Dishwasher tablets" }).click();
  await shot(page, "6-last-item-menu");
  // Not clipped by the card: a tap on Remove lands on Remove.
  const remove = page.getByRole("menuitem", { name: "Remove" });
  expect(
    await remove.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return hit != null && el.contains(hit);
    }),
  ).toBe(true);
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await expect
    .poll(serverRegulars, { timeout: 20_000 })
    .toEqual({ Milk: "needed", Bread: "needed" });

  await device.close();
});
