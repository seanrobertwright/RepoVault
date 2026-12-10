// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(file), "utf8").replaceAll("\r\n", "\n").trim();

// The Open Font License asks for its text and the copyright notice next to the fonts.
it.each([
  ["@fontsource-variable/orbitron", "orbitron.txt"],
  ["@fontsource/rajdhani", "rajdhani.txt"],
  ["@fontsource-variable/fira-code", "fira-code.txt"],
])("serves the licence of %s with the UI", (font, file) => {
  const licence = read(`public/licenses/fonts/${file}`);

  expect(licence).toContain("SIL OPEN FONT LICENSE Version 1.1");
  expect(licence).toBe(read(`node_modules/${font}/LICENSE`));
});
