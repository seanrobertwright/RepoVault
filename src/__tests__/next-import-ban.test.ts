// @vitest-environment node
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

/** The rules that this line breaks in a file at this path. */
async function broken(filePath: string, line: string) {
  const [result] = await eslint.lintText(`${line}\n`, { filePath });
  return result.messages.map(({ ruleId }) => ruleId);
}

// The first case loads ESLint's whole configuration, which takes more than Vitest's
// default five seconds on a busy machine.
describe("importing Next.js", { timeout: 30_000 }, () => {
  it.each([
    ["src/components/new/card.tsx", `import "next/link";`],
    ["src/components/new/card.test.tsx", `import "next/navigation";`],
    ["src/hooks/use-new.ts", `import "next/navigation";`],
    ["src/stores/new-store.ts", `import "next";`],
    ["src/lib/new-format.ts", `import "next/image";`],
    ["src/shell/new.tsx", `import "next-auth/react";`],
    ["src/shell/routes/new.tsx", `import "nuqs";`],
    ["src/components/new/card.tsx", `export * from "next/dynamic";`],
  ])("fails lint in %s: %s", async (file, line) => {
    expect(await broken(file, line)).toContain("no-restricted-imports");
  });

  // The layout engine has its own import rule, which must not replace this one.
  it.each(["engine.ts", "persist.ts", "new.ts"])(
    "fails lint in src/lib/graph/layout/%s",
    async (file) => {
      expect(await broken(`src/lib/graph/layout/${file}`, `import "next/server";`)).toContain(
        "no-restricted-imports",
      );
    },
  );

  it.each([
    ["src/components/new/card.tsx", `void import("next/link");`],
    ["src/components/new/card.tsx", "void import(`next/link`);"],
    ["src/lib/graph/layout/new.ts", `void import("next");`],
    ["src/shell/new.tsx", `void import("next-auth/react");`],
    ["src/shell/routes/new.tsx", `void import("nuqs");`],
    ["src/hooks/use-new.ts", `export type Link = typeof import("next/link");`],
  ])("fails lint in %s: %s", async (file, line) => {
    expect(await broken(file, line)).toContain("no-restricted-syntax");
  });

  it("leaves other dynamic imports alone", async () => {
    const line = `void import("next-themes"); void import("./next/card");`;
    expect(await broken("src/components/new/card.tsx", line)).not.toContain("no-restricted-syntax");
  });

  it.each(["src/app/api/new/route.ts", "src/lib/auth.ts", "src/lib/pages/new.ts"])(
    "is fine in the server's %s",
    async (file) => {
      const rules = await broken(file, `import "next/server"; void import("next/server");`);
      expect(rules).not.toContain("no-restricted-imports");
      expect(rules).not.toContain("no-restricted-syntax");
    },
  );
});
