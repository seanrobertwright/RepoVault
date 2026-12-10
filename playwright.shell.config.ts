import { defineConfig, devices } from "@playwright/test";

const PORT = 6811;
const VITE_CONFIG = "e2e/shell/vite.config.mts";

// Tests the built shell with its security headers on. The tests answer the API
// themselves, so this needs no database, Next.js or network.
export default defineConfig({
  testDir: "./e2e/shell",
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx vite build -c ${VITE_CONFIG} && npx vite preview -c ${VITE_CONFIG} --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
