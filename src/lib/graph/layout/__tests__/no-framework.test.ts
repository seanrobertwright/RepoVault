// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * LAYOUT-01, success criterion 4: redundant static guard behind the ESLint
 * no-restricted-imports scoped override (so the rule cannot be silently
 * disabled). Dynamically enumerates every *.ts source file under
 * src/lib/graph/layout/ — excluding the __tests__ directory and persist.ts
 * (the persistence adapter is allowed to import Prisma, never Pixi/React) — and
 * asserts none imports Pixi or React. Enumerating dynamically means files added
 * by plans 02-04 are automatically covered without editing this test.
 */

const LAYOUT_DIR = join(process.cwd(), "src", "lib", "graph", "layout");

// Matches ESM/CJS imports from the forbidden framework roots:
//   import ... from "pixi.js" | "@pixi/anything" | "pixi-viewport"
//   import ... from "react" | "react-dom" | "react/anything"
//   require("react") etc.
const FORBIDDEN_IMPORT =
  /(?:import[^;]*?from\s*|require\s*\(\s*)["'](?:pixi\.js|@pixi\/[^"']*|pixi-viewport|react|react-dom|react\/[^"']*)["']/;

function collectLayoutSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue; // tests may reference frameworks
      out.push(...collectLayoutSources(join(dir, entry.name)));
      continue;
    }
    if (!entry.name.endsWith(".ts")) continue;
    if (entry.name === "persist.ts") continue; // adapter exception
    out.push(join(dir, entry.name));
  }
  return out;
}

describe("layout engine is framework-free (LAYOUT-01)", () => {
  const sources = collectLayoutSources(LAYOUT_DIR);

  it("enumerates at least the three leaf source files", () => {
    expect(sources.length).toBeGreaterThanOrEqual(3);
  });

  it.each(sources.map((f) => [f]))(
    "%s does not import Pixi or React",
    (file) => {
      const text = readFileSync(file, "utf8");
      expect(FORBIDDEN_IMPORT.test(text)).toBe(false);
    }
  );
});
