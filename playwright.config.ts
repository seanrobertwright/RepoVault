import { defineConfig, devices } from "@playwright/test";
import { E2E_DATA_DIR } from "./e2e/database";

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
    // The app as it ships: one Rust server with the built UI and the API. Each run starts
    // on an empty data folder. The server makes the database before it answers, and
    // global-setup.ts then signs the test user in.
    command: `node -e "require('node:fs').rmSync(process.argv[1], { recursive: true, force: true })" "${E2E_DATA_DIR}" && npm run build && cargo run --quiet --package repovault-server --locked -- --port 6809 --data-dir "${E2E_DATA_DIR}" --ui-dir dist`,
    url: "http://localhost:6809/healthz",
    // A server that is already running uses the developer's database, so stop it
    // before running these tests.
    reuseExistingServer: false,
    timeout: 600_000,
    // The server won't start without a GitHub OAuth App. The tests never reach GitHub:
    // global-setup.ts seeds the signed-in session, so these stand-ins are enough.
    env: {
      GITHUB_CLIENT_ID: "e2e-client",
      GITHUB_CLIENT_SECRET: "e2e-secret",
    },
  },
});
