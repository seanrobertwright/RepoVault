import { defineConfig, devices } from "@playwright/test";
import { E2E_DATABASE_URL } from "./e2e/database";

export default defineConfig({
  globalSetup: require.resolve("./e2e/global-setup"),
  testDir: "./e2e",
  // These run with playwright.shell.config.ts.
  testIgnore: "shell/**",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // The specs write to one SQLite database, which two writers at once would lock.
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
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
    // The app as it ships: one server with the built UI and the API.
    command: "npx prisma migrate deploy && npm run build && npm run start",
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      AUTH_SECRET: "end-to-end-tests",
      AUTH_TRUST_HOST: "true",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    url: "http://localhost:6809",
    // A server that is already running uses the developer's database, so stop it
    // before running these tests.
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
