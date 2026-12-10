// @vitest-environment node
import { tmpdir } from "node:os";
import { readdirSync, realpathSync } from "node:fs";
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
    const applied = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
      "SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY name",
    );
    const migrations = readdirSync("prisma/migrations", { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    expect(applied.map(({ name }) => name)).toEqual(migrations);
  });
});
