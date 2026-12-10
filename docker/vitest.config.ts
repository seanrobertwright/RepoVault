import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

// Tests of the built image. They need Docker, so `npm test` leaves them out.
export default defineConfig({
  root: resolve(__dirname, ".."),
  test: {
    environment: "node",
    include: ["docker/**/*.test.ts"],
    globalSetup: ["docker/build-image.ts"],
    testTimeout: 180_000,
    hookTimeout: 120_000,
  },
});
