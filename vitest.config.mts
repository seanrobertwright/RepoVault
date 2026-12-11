import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";
import { aboutRepoVault } from "./src/shell/about-repovault";
import { noServerCode } from "./src/shell/no-server-code";

export default defineConfig({
  // The second one gives the About page the version and the licence.
  plugins: [react(), aboutRepoVault().plugin],
  test: {
    environment: "jsdom",
    globals: true,
    globalSetup: ["./src/__tests__/global-setup.ts"],
    setupFiles: ["./src/__tests__/setup.ts"],
    // All test files share one throwaway database per run (see global-setup.ts).
    // Parallel file execution causes SQLITE_BUSY/deadlocks even with
    // busy_timeout=5000 because the libsql adapter serializes at the connection
    // level, so files run one at a time.
    fileParallelism: false,
    // next-auth imports "next/server" without a file extension, which Vite can
    // resolve and Node cannot. Tests that run the real Auth.js need this.
    server: { deps: { inline: ["next-auth"] } },
    coverage: {
      provider: "v8",
      include: ["src/lib/**", "src/hooks/**", "src/components/**", "src/shell/**"],
    },
    projects: [
      {
        extends: true,
        test: {
          name: "app",
          include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts", "contract/harness/**/*.test.ts"],
          exclude: ["node_modules", "e2e", "src/shell/**"],
        },
      },
      // The shell, with the same import rules as its build.
      {
        extends: true,
        plugins: [noServerCode()],
        test: {
          name: "shell",
          include: ["src/shell/**/*.test.{ts,tsx}"],
          testTimeout: 20_000,
        },
      },
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
