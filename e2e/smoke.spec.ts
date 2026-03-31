import { test as unauthTest, expect as unauthExpect } from "@playwright/test";
import { test, expect } from "./fixtures";

unauthTest("redirects to login when unauthenticated", async ({ page }) => {
  await page.goto("/");
  await unauthExpect(page).toHaveURL(/login/);
});

test("authenticated user reaches dashboard", async ({ page }) => {
  await page.goto("/");
  // Should NOT redirect to login — session cookie is injected
  await expect(page).not.toHaveURL(/login/);
  // Dashboard should load
  await expect(page.locator("body")).toBeVisible();
});
