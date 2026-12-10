import { test as base } from "@playwright/test";
import { TEST_SESSION_TOKEN } from "./auth-setup";

/**
 * Custom test fixture that injects the auth session cookie
 * before each test, bypassing GitHub OAuth for e2e tests.
 */
export const test = base.extend({
  page: async ({ page, baseURL }, runTest) => {
    const domain = new URL(baseURL!).hostname;
    await page.context().addCookies([
      {
        name: "authjs.session-token",
        value: TEST_SESSION_TOKEN,
        domain,
        path: "/",
      },
    ]);
    await runTest(page);
  },
});

export { expect } from "@playwright/test";
