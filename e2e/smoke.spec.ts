import { test, expect } from "@playwright/test";

test("app loads login page when unauthenticated", async ({ page }) => {
  await page.goto("/");
  // Should redirect to login or show login page
  await expect(page).toHaveURL(/login/);
});
