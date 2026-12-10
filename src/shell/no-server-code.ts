import type { Plugin } from "vite";

const SERVER_ONLY = /\/src\/(generated\/prisma\/|lib\/(prisma|auth)\.ts$)/;

/**
 * Fails when the shell imports the database or sign-in code, even through another
 * module. A production build can drop such an import unnoticed, and the page then
 * breaks only in development, where the browser loads every module.
 */
export function noServerCode(): Plugin {
  return {
    name: "repovault:no-server-code",
    enforce: "pre",
    load(id) {
      const file = id.replaceAll("\\", "/").split("?")[0];
      if (SERVER_ONLY.test(file)) {
        throw new Error(`The shell imports ${file}, which only runs on the server.`);
      }
    },
  };
}
