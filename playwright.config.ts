import { defineConfig, devices } from "@playwright/test";
import { E2E_DATABASE_URL } from "./e2e/database";

export default defineConfig({
  globalSetup: require.resolve("./e2e/global-setup"),
  testDir: "./e2e",
  // These run with playwright.shell.config.ts.
  testIgnore: "shell/**",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: "http://localhost:6809",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npx prisma migrate deploy && npm run dev",
    env: { DATABASE_URL: E2E_DATABASE_URL },
    url: "http://localhost:6809",
    // A server that is already running uses the developer's database, so stop it
    // before running these tests.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
