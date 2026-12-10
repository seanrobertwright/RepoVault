import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    globalSetup: ["./src/__tests__/global-setup.ts"],
    setupFiles: ["./src/__tests__/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts", "contract/harness/**/*.test.ts"],
    exclude: ["node_modules", "e2e"],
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
      include: ["src/lib/**", "src/hooks/**", "src/components/**"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
