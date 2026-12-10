import path from "node:path";
import type { Plugin } from "vite";

// TEMPORARY, removed in #44. Components shared with the Next.js UI still import
// Next.js modules. In the Vite shell these files take their place.
const STAND_INS: Record<string, string> = {
  "next/link": "link.tsx",
  "next/navigation": "navigation.ts",
  "next-auth/react": "auth.ts",
};

/**
 * Points the imports above at their stand-ins, and fails on any other Next.js
 * import so that the real package never ends up in the shell.
 */
export function nextStandIn(): Plugin {
  return {
    name: "repovault:next-stand-in",
    enforce: "pre",
    resolveId(id, importer) {
      if (Object.hasOwn(STAND_INS, id)) {
        return path.resolve(import.meta.dirname, STAND_INS[id]).replaceAll("\\", "/");
      }
      if (/^(next|next-auth|nuqs)(\/|$)/.test(id)) {
        throw new Error(
          `${importer ?? "The shell"} imports "${id}", which has no stand-in in src/shell/next-stand-in.`,
        );
      }
    },
  };
}
