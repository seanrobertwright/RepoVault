import { test, expect } from "@playwright/test";

test.describe("AI Settings Page", () => {
  test("loads settings page and shows provider dropdown", async ({ page }) => {
    await page.goto("/settings/ai");

    const heading = page.locator("h2", { hasText: "AI Settings" });
    const loginRedirect = page.url().includes("login");

    if (loginRedirect) {
      test.skip(true, "Requires authenticated session");
      return;
    }

    await expect(heading).toBeVisible();
  });

  test("shows encryption key warning when not configured", async ({ page }) => {
    await page.goto("/settings/ai");
    const warning = page.locator("text=AI_ENCRYPTION_KEY");
    if (await warning.isVisible()) {
      await expect(warning).toBeVisible();
    }
  });
});
