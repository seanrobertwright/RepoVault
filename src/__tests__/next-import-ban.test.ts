// @vitest-environment node
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

/** The rules that this line breaks in a file at this path. */
async function broken(filePath: string, line: string) {
  const [result] = await eslint.lintText(`${line}\n`, { filePath });
  return result.messages.map(({ ruleId }) => ruleId);
}

describe("importing Next.js", () => {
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

  it.each(["src/app/api/new/route.ts", "src/lib/auth.ts", "src/lib/pages/new.ts"])(
    "is fine in the server's %s",
    async (file) => {
      expect(await broken(file, `import "next/server";`)).not.toContain("no-restricted-imports");
    },
  );
});
