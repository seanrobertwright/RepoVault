import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Json } from "./mask";

/** An entry of intended-differences.json. */
export interface Difference {
  title: string;
  reason: string;
  /** The cases that show it. */
  cases: string[];
}

/**
 * The recorded results. A case's file is `<case>.json`. A case named in
 * intended-differences.json, where the Rust server answers differently from the Next.js
 * version, has `<case>.rust.json` instead. What Next.js answered is in the history.
 */
export function createGolden(options: { dir: string; update: boolean; differences: Difference[] }) {
  const { dir, update } = options;
  const different = new Set(options.differences.flatMap((difference) => difference.cases));
  const fileOf = (name: string) => `${name}${different.has(name) ? ".rust" : ""}.json`;

  return {
    /** What the case should produce. With the update flag, records `actual` first. */
    expected(name: string, actual: Json): Json {
      const file = join(dir, fileOf(name));
      if (update) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
      }
      if (!existsSync(file)) {
        throw new Error(`${name} has no golden file. Record it with: npm run contract -- -u`);
      }
      return JSON.parse(readFileSync(file, "utf8"));
    },

    /** Golden files without a case. With the update flag, deletes them instead. */
    leftOver(cases: string[]): string[] {
      const wanted = new Set(cases.map(fileOf));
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
