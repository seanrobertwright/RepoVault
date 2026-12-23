import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

// The live check, against the real GitHub and AI services. See README.md in this folder.
export default defineConfig({
  root: resolve(__dirname, "../.."),
  test: {
    environment: "node",
    include: ["contract/live/*.test.ts"],
    // One server, and one signed-in user whose AI settings each check changes in turn.
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 60_000,
  },
});
