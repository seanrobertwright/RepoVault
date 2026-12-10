import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Json } from "./mask";
import type { Backend } from "./options";

/** An entry of intended-differences.json. */
export interface Difference {
  title: string;
  reason: string;
  /** The cases that show it. Empty until its routes have cases. */
  cases: string[];
}

/**
 * The recorded results. `<case>.json` is what Next.js does, and holds for Rust too.
 * A case named in intended-differences.json also has `<case>.rust.json`.
 */
export function createGolden(options: {
  dir: string;
  backend: Backend;
  update: boolean;
  differences: Difference[];
}) {
  const { dir, backend, update } = options;
  const different = new Set(options.differences.flatMap((difference) => difference.cases));

  return {
    /** What the case should produce. With the update flag, records `actual` first. */
    expected(name: string, actual: Json): Json {
      const isDifferent = backend === "rust" && different.has(name);
      const file = join(dir, `${name}${isDifferent ? ".rust" : ""}.json`);
      if (update && (backend === "next" || isDifferent)) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
      }
      if (!existsSync(file)) {
        throw new Error(
          backend === "rust" && !isDifferent
            ? `${name} has no golden file. Record it on Next.js first.`
            : `${name} has no golden file. Record it with: npm run contract -- -u`,
        );
      }
      return JSON.parse(readFileSync(file, "utf8"));
    },

    /** Golden files without a case. With the update flag, deletes them instead. */
    leftOver(cases: string[]): string[] {
      const wanted = new Set([
        ...cases.map((name) => `${name}.json`),
        ...cases.filter((name) => different.has(name)).map((name) => `${name}.rust.json`),
      ]);
      const extra = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1).replaceAll("\\", "/"))
        .filter((file) => !wanted.has(file));
      if (!update) return extra;
      for (const file of extra) rmSync(join(dir, file));
      return [];
    },
  };
}
