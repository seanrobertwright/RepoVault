// @vitest-environment node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/ci/changed-jobs.mjs");

function run(...files: string[]) {
  const { status, stdout } = spawnSync(process.execPath, [SCRIPT], {
    input: files.map((file) => `${file}\0`).join(""),
    encoding: "utf8",
  });
  expect(status).toBe(0);
  return stdout;
}

describe("changed jobs", () => {
  it("skips the frontend job when only documentation changed", () => {
    expect(
      run("README.md", "docs/deployment-remote.md", "docs/a b.png", ".planning/STATE.md"),
    ).toBe("frontend=false\n");
  });

  it.each([
    ["source", "src/lib/utils.ts"],
    ["the workflow", ".github/workflows/ci.yml"],
    ["dependencies", "package-lock.json"],
    ["text under src, which the build can import", "src/content/guide.md"],
    ["a script inside docs, which lint covers", "docs/example.js"],
    ["Python requirements", "python-agent/requirements.txt"],
  ])("runs it when %s changed alongside documentation", (_name, file) => {
    expect(run("README.md", file)).toBe("frontend=true\n");
  });

  it("runs it when the list of changes is empty", () => {
    expect(run()).toBe("frontend=true\n");
  });
});
