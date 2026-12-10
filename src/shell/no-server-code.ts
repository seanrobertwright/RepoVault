import type { Plugin } from "vite";

const SERVER_ONLY = /\/src\/(generated\/prisma\/|lib\/(prisma|auth)\.ts$)/;

/** The server's framework and its sign-in library. The shell has its own router and session. */
const NEXT = /^(next|next-auth)(\/|$)/;

/**
 * Fails when the shell imports the database, the sign-in code or Next.js, even through
 * another module. A production build can drop such an import unnoticed, and the page then
 * breaks only in development, where the browser loads every module.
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
    load(id) {
      const file = id.replaceAll("\\", "/").split("?")[0];
      if (SERVER_ONLY.test(file)) {
        throw new Error(`The shell imports ${file}, which only runs on the server.`);
      }
    },
  };
}
