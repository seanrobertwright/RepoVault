// @vitest-environment node
import { tmpdir } from "node:os";
import { realpathSync } from "node:fs";
import { relative, isAbsolute } from "node:path";
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";

describe("test database", () => {
  it("is a throwaway file in the OS temp folder, never a developer's database", async () => {
    const [main] = await prisma.$queryRawUnsafe<Array<{ file: string }>>(
      "SELECT file FROM pragma_database_list WHERE name = 'main'",
    );

    const fromTemp = relative(realpathSync(tmpdir()), realpathSync(main.file));
    expect(isAbsolute(fromTemp)).toBe(false);
    expect(fromTemp.startsWith("..")).toBe(false);
  });

  it("has every migration applied", async () => {
    await expect(prisma.commit.count()).resolves.toBeTypeOf("number");
  });
});
