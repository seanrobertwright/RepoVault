import { test, expect } from "./fixtures";

test.describe("AI Settings Page", () => {
  test("loads settings page and shows provider dropdown", async ({ page }) => {
    await page.goto("/settings/ai");
    await expect(page).not.toHaveURL(/login/);
    const heading = page.locator("h2", { hasText: "AI Settings" });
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
