import { expect, test } from "@playwright/test";

const widths = [320, 375, 768, 1024, 1440];
const projectPaths = ["/work/pantri", "/work/garden", "/work/momentum"];

test("homepage reaches the reporting case study", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "I build web products that hold up in production.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Download CV" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Download CV" }).first()).toHaveAttribute(
    "href",
    "/cv.pdf",
  );
  await expect(page.getByRole("link", { name: "View Pantri" })).toBeVisible();
  await expect(page.getByText("Card payments before a 30-day invoice")).toHaveCount(0);

  await page.getByRole("link", { name: /Read the full case study/ }).click();
  await expect(page).toHaveURL(/\/case-studies\/reporting$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Rebuilding a reporting system without buying a new database",
  );
});

test("a project page is reachable from the homepage", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "View Pantri" }).click();
  await expect(page).toHaveURL(/\/work\/pantri$/);
  await expect(page.getByRole("heading", { level: 1, name: "Pantri" })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: "Home" })
    .click();
  await expect(page).toHaveURL("/");
});

test("direct navigation opens each published project", async ({ page }) => {
  for (const path of projectPaths) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
  }
});

test("404 page handles unknown routes", async ({ page }) => {
  const response = await page.goto("/this-page-does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to the homepage" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the homepage" }).click();
  await expect(page).toHaveURL("/");
});

test("unpublished case studies are not found", async ({ page }) => {
  const response = await page.goto("/case-studies/stripe");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("pages expose a single h1 and useful image alt text", async ({ page }) => {
  for (const path of ["/", ...projectPaths, "/case-studies/reporting"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

    const alts = await page
      .locator("main img")
      .evaluateAll((images) => images.map((image) => image.getAttribute("alt")));
    for (const alt of alts) {
      expect((alt ?? "").trim().length).toBeGreaterThan(0);
    }
  }
});

test("keyboard users can reach a project and the case study", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Joe Harrison" })).toBeFocused();

  const study = page.getByRole("link", { name: /Read the full case study/ });
  const project = page.getByRole("link", { name: "View Pantri" });
  for (let step = 0; step < 8; step += 1) {
    if (await study.evaluate((element) => element === document.activeElement)) {
      break;
    }
    await page.keyboard.press("Tab");
  }
  await expect(study).toBeFocused();

  for (let step = 0; step < 8; step += 1) {
    if (await project.evaluate((element) => element === document.activeElement)) {
      break;
    }
    await page.keyboard.press("Tab");
  }
  await expect(project).toBeFocused();
});

test("sitemap and robots are published for crawlers", async ({ page }) => {
  const robots = await page.goto("/robots.txt");
  expect(robots?.status()).toBe(200);
  expect(robots?.headers()["content-type"]).toMatch(/text\/plain/);
  const robotsBody = await robots?.text();
  expect(robotsBody).toContain("Sitemap: https://joescript.io/sitemap.xml");

  const sitemap = await page.goto("/sitemap.xml");
  expect(sitemap?.status()).toBe(200);
  expect(sitemap?.headers()["content-type"]).toMatch(/xml/);
  const sitemapBody = await sitemap?.text();
  expect(sitemapBody).toContain("https://joescript.io/");
  expect(sitemapBody).toContain("https://joescript.io/work/pantri");
  expect(sitemapBody).toContain("https://joescript.io/case-studies/reporting");
  expect(sitemapBody).not.toContain("https://joescript.io/case-studies/stripe");
});

test("canonical and open graph tags are present", async ({ page }) => {
  await page.goto("/work/pantri");
  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveAttribute("href", "https://joescript.io/work/pantri");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    "content",
    /Pantri · Joe Harrison/,
  );
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    "content",
    /shared pantry/i,
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    "https://joescript.io/og.png",
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    "content",
    "summary_large_image",
  );
});

test("pages do not scroll sideways", async ({ page }) => {
  for (const path of ["/", "/case-studies/reporting"]) {
    await page.goto(path);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(width);
    }
  }
});

test("200% zoom does not overflow the homepage", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.evaluate(() => {
    document.documentElement.style.zoom = "2";
  });
  const overflows = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth > root.clientWidth;
  });
  expect(overflows).toBe(false);
});

test("reduced motion removes transitions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const duration = await page
    .locator(".text-link")
    .first()
    .evaluate((element) => {
      return getComputedStyle(element).transitionDuration;
    });
  expect(duration).toBe("0s");
});

test("light and dark schemes use the specified backgrounds", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(245, 241, 235)");

  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(23, 19, 19)");
});

test("desktop header links reach each homepage section", async ({ page }) => {
  await page.goto("/work/garden");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Projects" }).click();
  await expect(page).toHaveURL(/\/#work$/);
  await expect(page.locator("#work")).toBeInViewport();
  await nav.getByRole("link", { name: "Contact" }).click();
  await expect(page.locator("#contact")).toBeInViewport();
});

test("phones keep the CV link and hide the section links", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Download CV" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Projects" })).toBeHidden();
});

test("the hero offers email and the CV", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Email me" })).toHaveAttribute(
    "href",
    "mailto:joe@joescript.io",
  );
});

test("clicking anywhere on a project card opens the project", async ({ page }) => {
  await page.goto("/");
  // Click the screenshot area, well away from the text links.
  await page
    .locator(".project-card")
    .filter({ hasText: "Garden" })
    .click({ position: { x: 40, y: 40 } });
  await expect(page).toHaveURL(/\/work\/garden$/);
});

test("each page ends with a link onward, wrapping back to the case study", async ({ page }) => {
  await page.goto("/case-studies/reporting");
  const next = page.getByRole("navigation", { name: "Next page" }).getByRole("link");
  await expect(next).toContainText("Pantri");
  await next.click();
  await expect(page).toHaveURL(/\/work\/pantri$/);

  await page.goto("/work/momentum");
  await page.getByRole("navigation", { name: "Next page" }).getByRole("link").click();
  await expect(page).toHaveURL(/\/case-studies\/reporting$/);
});
