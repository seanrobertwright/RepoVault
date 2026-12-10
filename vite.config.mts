import path from "node:path";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { THEME_SCRIPT } from "./src/lib/appearance";
import { nextStandIn } from "./src/shell/next-stand-in/vite-plugin";
import { noServerCode } from "./src/shell/no-server-code";
import { securityHeaders } from "./src/shell/headers";

const fromRepo = (file: string) => path.resolve(import.meta.dirname, file);

// The static UI that replaces the Next.js one (src/shell).
export default defineConfig({
  root: fromRepo("src/shell"),
  publicDir: fromRepo("public"),
  plugins: [
    nextStandIn(),
    noServerCode(),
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
  resolve: { alias: { "@": fromRepo("src") } },
  css: { postcss: import.meta.dirname },
  server: {
    // The address that GitHub sign-in comes back to. `npm run dev:shell` starts
    // Next.js on the port below, and the browser only ever talks to this one.
    port: 6809,
    strictPort: true,
    proxy: {
      "^/api/": {
        target: "http://localhost:6810",
        // Auth.js builds its addresses from the Host header, so keep the browser's.
        changeOrigin: false,
      },
    },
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
