import { test as signedOut } from "@playwright/test";
import { test, expect } from "./fixtures";

signedOut("a signed-out user is sent to the login page, and the address is kept", async ({ page }) => {
  await page.goto("/repos?sort=stars");
  await expect(page).toHaveURL("/login?callbackUrl=%2Frepos%3Fsort%3Dstars");
  await expect(page.getByRole("button", { name: /sign in with github/i })).toBeVisible();
});

test("a signed-in user reaches the dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Collections" })).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("an address the app does not know shows the not-found page", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
