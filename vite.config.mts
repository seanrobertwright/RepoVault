import path from "node:path";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type ProxyOptions } from "vite";
import { RUST_DEV_PORT } from "./scripts/dev/rust-port.mjs";
import { THEME_SCRIPT } from "./src/lib/appearance";
import { aboutRepoVault } from "./src/shell/about-repovault";
import { noServerCode } from "./src/shell/no-server-code";
import { securityHeaders } from "./src/shell/headers";

const fromRepo = (file: string) => path.resolve(import.meta.dirname, file);

const about = aboutRepoVault();

/** The Rust server, which `npm run dev` starts, answers the API and the health check. */
const RUST: ProxyOptions = {
  target: `http://localhost:${RUST_DEV_PORT}`,
  // It builds addresses from the Host header, so keep the browser's.
  changeOrigin: false,
};

// The UI (src/shell), built to static files that the Rust server serves.
export default defineConfig({
  root: fromRepo("src/shell"),
  publicDir: fromRepo("public"),
  plugins: [
    noServerCode(),
    about.plugin,
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: fromRepo("src/shell/routes"),
      generatedRouteTree: fromRepo("src/shell/routeTree.gen.ts"),
      quoteStyle: "double",
      semicolons: true,
    }),
    react(),
    {
      name: "repovault:theme-script",
      transformIndexHtml: () => [
        { tag: "script", children: THEME_SCRIPT, injectTo: "head-prepend" },
      ],
    },
  ],
  worker: { plugins: () => [about.workerPlugin] },
  resolve: { alias: { "@": fromRepo("src") } },
  css: { postcss: import.meta.dirname },
  server: {
    // The address that GitHub sign-in comes back to. `npm run dev` starts the Rust
    // server on RUST_DEV_PORT, and the browser only ever talks to this one.
    port: 6809,
    strictPort: true,
    proxy: { "^/api(/|$)": RUST, "^/healthz$": RUST },
    // The folder also holds the database, so serve the code and nothing else.
    fs: { allow: [fromRepo("src"), fromRepo("node_modules")] },
  },
  // `vite preview` serves the build with the headers that the real server sends.
  preview: { headers: securityHeaders() },
  build: {
    outDir: fromRepo("dist"),
    emptyOutDir: true,
    // Vite turns small files into `data:` addresses, which the policy blocks for fonts.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
  },
});
