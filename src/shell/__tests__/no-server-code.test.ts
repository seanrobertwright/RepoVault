// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "vite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { noServerCode } from "../no-server-code";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(resolve("src/shell/__tests__/build-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** Builds a script that imports `module` through another file. */
function buildWith(module: string) {
  writeFileSync(`${folder}/between.ts`, `import * as it from ${JSON.stringify(module)};\nconsole.log(it);`);
  writeFileSync(`${folder}/entry.ts`, `import "./between";`);
  return build({
    configFile: false,
    logLevel: "silent",
    plugins: [noServerCode()],
    resolve: { alias: { "@": resolve("src") } },
    build: { write: false, rollupOptions: { input: `${folder}/entry.ts` } },
  });
}

describe("building the shell", () => {
  it.each(["next/server", "next-auth/react", "@/lib/prisma", "@/lib/auth"])(
    "fails when it would contain %s",
    async (module) => {
      await expect(buildWith(module)).rejects.toThrow("only runs on the server");
    },
  );

  it("passes with code that runs in a browser", async () => {
    await expect(buildWith("@/lib/utils")).resolves.toBeDefined();
  });
});
