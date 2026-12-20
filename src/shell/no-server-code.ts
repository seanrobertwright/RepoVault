import type { Plugin } from "vite";

/** The framework and sign-in library of the Node version. The shell has its own router and session. */
const NEXT = /^(next|next-auth)(\/|$)/;

/**
 * Fails when the shell imports Next.js, even through another module. A production build can
 * drop such an import unnoticed, and the page then breaks only in development, where the
 * browser loads every module.
 */
export function noServerCode(): Plugin {
  return {
    name: "repovault:no-server-code",
    enforce: "pre",
    resolveId(id, importer) {
      if (NEXT.test(id)) {
        throw new Error(`${importer ?? "The shell"} imports "${id}", which only runs on the server.`);
      }
    },
  };
}
