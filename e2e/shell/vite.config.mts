import path from "node:path";
import { defineConfig, mergeConfig } from "vite";
import shell from "../../vite.config.mjs";

const fromRepo = (file: string) => path.resolve(import.meta.dirname, "../..", file);

// The shell as it ships, plus a page with the file view. No page of the shell opens the
// editor until #41.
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
