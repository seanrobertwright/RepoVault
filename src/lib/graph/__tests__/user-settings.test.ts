// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * UserSettings additions (DATA-01): enableAiExplanations default=false
 * and graphStalenessMs default=300000.
 *
 * These fields are verified statically against the schema text. Runtime
 * verification is covered by Plan 17 (SETTING-01 toggle) and Plan 04
 * (graphStalenessMs consumption in the sync orchestrator).
 */

const SCHEMA_PATH = join(process.cwd(), "prisma", "schema.prisma");

describe("UserSettings additions (DATA-01)", () => {
  it("defines enableAiExplanations as Boolean with default(false)", () => {
    const schema = readFileSync(SCHEMA_PATH, "utf8");
    const block = schema.match(/model UserSettings \{[\s\S]*?\n\}/);
    expect(block).not.toBeNull();
    expect(block![0]).toMatch(/enableAiExplanations\s+Boolean\s+@default\(false\)/);
  });

  it("defines graphStalenessMs as Int with default(300000)", () => {
    const schema = readFileSync(SCHEMA_PATH, "utf8");
    const block = schema.match(/model UserSettings \{[\s\S]*?\n\}/);
    expect(block).not.toBeNull();
    expect(block![0]).toMatch(/graphStalenessMs\s+Int\s+@default\(300000\)/);
  });
});
