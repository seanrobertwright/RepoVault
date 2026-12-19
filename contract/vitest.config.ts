import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

// The contract suite: sends HTTP requests to a real server, and resets and reads its database file. See README.md.
export default defineConfig({
  root: resolve(__dirname, ".."),
  test: {
    environment: "node",
    include: ["contract/*.test.ts"],
    globalSetup: ["contract/harness/global-setup.ts"],
    // All cases share one server and one database.
    fileParallelism: false,
    testTimeout: 30_000,
    // Resetting the database before a case can take over the default 10 s on a busy machine.
    hookTimeout: 30_000,
  },
});
