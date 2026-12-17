import path from "node:path";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type ProxyOptions } from "vite";
import backends from "./backends.json";
import { THEME_SCRIPT } from "./src/lib/appearance";
import { aboutRepoVault } from "./src/shell/about-repovault";
import { noServerCode } from "./src/shell/no-server-code";
import { securityHeaders } from "./src/shell/headers";

const fromRepo = (file: string) => path.resolve(import.meta.dirname, file);

const about = aboutRepoVault();


/** Sends each address to the backend that backends.json says owns it, first match first. */
function proxyByOwner(): Record<string, ProxyOptions> {
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return Object.fromEntries(
    backends.routes.map(({ prefix, backend }) => [
      `^${escape(prefix)}`,
      {
        target: `http://localhost:${backends.devPorts[backend as keyof typeof backends.devPorts]}`,
        // Both build addresses from the Host header, so keep the browser's.
        changeOrigin: false,
      },
    ]),
  );
}

// The UI (src/shell), built to static files that Next.js serves.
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
    // The address that GitHub sign-in comes back to. `npm run dev` starts
    // Next.js and the Rust server on the ports in backends.json, and the browser
    // only ever talks to this one.
    port: 6809,
    strictPort: true,
    proxy: proxyByOwner(),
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
