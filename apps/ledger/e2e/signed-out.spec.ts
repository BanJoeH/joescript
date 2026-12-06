import { expect, test } from "@playwright/test";

const PROTECTED_PATHS = [
  "/",
  "/transactions",
  "/recurring",
  "/rules",
  "/rules/seed-group-fuel",
  "/export",
  "/search",
  "/settings",
  "/sync",
  "/admin/allowed-emails",
];

test.describe("signed out", () => {
  for (const path of PROTECTED_PATHS) {
    test(`${path} redirects to the login page`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(302);
      expect(response.headers().location).toMatch(/\/login$/);
    });
  }

  test("login page renders and hydrates under the CSP", async ({ page }) => {
    const cspErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && /Content Security Policy/i.test(message.text())) {
        cspErrors.push(message.text());
      }
    });

    const response = await page.goto("/login");
    const headers = response?.headers() ?? {};
    expect(headers["content-security-policy"]).toContain("'nonce-");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["cache-control"]).toBe("private, no-store");

    const button = page.getByRole("button", { name: "Continue with Google" });
    await expect(button).toBeVisible();
    // The theme toggle only reacts once React has hydrated.
    await page.getByRole("button", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(cspErrors).toEqual([]);
  });

  test("Sync now is refused without a session", async ({ request, baseURL }) => {
    const response = await request.post("/sync", {
      headers: { origin: baseURL ?? "" },
      form: { intent: "sync" },
      maxRedirects: 0,
    });
    // Same-origin but signed out: redirected to log in, never runs.
    expect(response.status()).toBe(302);
    expect(response.headers().location).toMatch(/\/login$/);
  });

  test("setting a target is refused without a session", async ({ request, baseURL }) => {
    const response = await request.post("/?index", {
      headers: { origin: baseURL ?? "" },
      form: { intent: "set-target", ruleId: "seed-group-groceries", target: "1" },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toMatch(/\/login$/);
  });

  test("cross-site form posts are refused", async ({ request }) => {
    const response = await request.post("/logout", {
      headers: { origin: "https://evil.example" },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(403);
  });
});
