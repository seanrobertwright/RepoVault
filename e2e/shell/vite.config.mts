import path from "node:path";
import { defineConfig, mergeConfig } from "vite";
import shell from "../../vite.config.mjs";

const fromRepo = (file: string) => path.resolve(import.meta.dirname, "../..", file);

// The shell as it ships, plus a page with the file view, which the test can open without
// GitHub.
export default defineConfig(
  mergeConfig(shell, {
    build: {
      outDir: fromRepo("build/e2e-shell"),
      rollupOptions: {
        input: [
          fromRepo("src/shell/index.html"),
          fromRepo("src/shell/__tests__/file-view-page.html"),
        ],
      },
    },
  }),
);
