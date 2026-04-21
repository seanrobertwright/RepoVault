import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/__tests__/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["node_modules", "e2e"],
    // Phase 16+ sync tests write to the shared dev.db through the libsql
    // adapter. Parallel file execution causes SQLITE_BUSY/deadlocks even
    // with busy_timeout=5000 because the adapter serializes at the
    // connection level. Single-fork execution keeps the whole suite on one
    // libsql client and one transaction queue — slightly slower overall,
    // but deterministic. See .planning/phases/16-data-layer-sync-foundation/
    // 16-02-SUMMARY.md §"Deviations from Plan" for full context.
    fileParallelism: false,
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
