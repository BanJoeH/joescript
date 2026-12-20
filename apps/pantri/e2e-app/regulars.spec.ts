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

test("regulars: copied from Usual suspects, checked, shopped, then a fresh start", async ({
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

  // The copy is made on the server: it shows once the page hears about it.
  const check = page.getByRole("button", { name: /Check regulars/ });
  await expect(async () => {
    if (!(await check.isVisible())) await page.reload();
    await expect(check).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await check.click();

  // Monthly things become now and then; this week's check skips the bread.
  await page.getByRole("button", { name: "Options for Dishwasher tablets" }).click();
  await page.getByRole("menuitem", { name: "Now and then" }).click();
  await expect(page.getByText("Maybe · never bought")).toBeVisible();
  // No ticks in the check: a tick only ever means bought.
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Bread not needed this shop" }).click();
  await expect(page.getByRole("button", { name: "Add Bread back" })).toBeVisible();
  await expect(page.getByText("Not this shop")).toBeVisible();
  await expect
    .poll(serverRegulars, { timeout: 20_000 })
    .toEqual({ Milk: "needed", Bread: "skipped", "Dishwasher tablets": "maybe" });
  await shot(page, "2-menu-check");

  // In the shop: milk to buy, no bread, the tablets faded as a maybe.
  await page
    .getByRole("link", { name: /Start shopping · 1 to buy/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "In the shop" })).toBeVisible();
  await expect(page.getByText("Milk", { exact: true })).toBeVisible();
  await expect(page.getByText("Bread", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add Dishwasher tablets to this shop" }),
  ).toBeVisible();
  await shot(page, "3-in-the-shop");

  await page.getByText("Milk", { exact: true }).click();
  await expect.poll(serverRegulars, { timeout: 20_000 }).toMatchObject({ Milk: "bought" });
  // Mid-shop: no nudge to start fresh.
  await expect(page.getByText("Start fresh for this shop?")).toHaveCount(0);

  // Bought today, so Start fresh asks first.
  await page.getByRole("button", { name: "Start fresh", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Start fresh mid-shop?" })).toBeVisible();
  // Let the "Got everything" confetti settle first.
  await page.waitForTimeout(4_000);
  await shot(page, "4-start-fresh-confirm");
  await page.getByRole("dialog").getByRole("button", { name: "Start fresh" }).click();
  await expect
    .poll(serverRegulars, { timeout: 20_000 })
    .toEqual({ Milk: "needed", Bread: "needed", "Dishwasher tablets": "maybe" });
  await expect(page.getByText("Regulars are back to the start of a shop.")).toBeVisible();

  const [pantry] = await serverQuery("select regulars_fresh_start_at from pantries where id = ?", [
    PANTRY.id,
  ]);
  expect(pantry?.regulars_fresh_start_at).not.toBeNull();

  // A week on, last shop's milk tick is still showing: the Menu nudges.
  const weekAgo = String(Date.now() - 7 * 24 * 60 * 60 * 1000);
  await serverQuery(
    "update regular_items set status = 'bought', last_bought_at = ? where pantry_id = ? and name = 'Milk'",
    [weekAgo, PANTRY.id],
  );
  await serverQuery("update pantries set regulars_fresh_start_at = ? where id = ?", [
    weekAgo,
    PANTRY.id,
  ]);
  // On another phone: this one keeps its own fresh start for a moment while the server
  // catches up, which a change made straight into the database doesn't wait for.
  const other = await newDevice(browser);
  const otherPage = await other.newPage();
  await otherPage.setViewportSize({ width: 390, height: 844 });
  await otherPage.goto(menuPath);
  await expect(otherPage.getByRole("button", { name: "Start fresh for this shop?" })).toBeVisible({
    timeout: 20_000,
  });
  await waitForHydrationOf(otherPage, "Start fresh");
  await otherPage.getByRole("button", { name: /Check regulars/ }).click();
  await expect(otherPage.getByText("Bought", { exact: true })).toBeVisible();
  await expect(otherPage.getByRole("button", { name: "Start fresh for this shop?" })).toBeVisible();
  await shot(otherPage, "5-menu-nudge");
  await other.close();

  await device.close();
});
