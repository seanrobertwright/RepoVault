// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { scrub } from "../mask";

// Covers golden files, and recorded answers of other services when there are some.
it("keeps tokens and personal data out of every recording", () => {
  const recordings = readdirSync("contract", { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".json"),
  );
  expect(recordings.length).toBeGreaterThan(0);
  for (const file of recordings) {
    const content = JSON.parse(readFileSync(join("contract", file), "utf8"));
    expect(scrub(content), file).toEqual(content);
  }
});
