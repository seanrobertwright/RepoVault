// @vitest-environment node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/ci/nightly-due.mjs");

/** What `gh run list --json headSha,conclusion` prints, newest first. */
type Runs = Array<{ headSha: string; conclusion: string }>;

function run(runs: Runs, sha = "new") {
  const { status, stdout } = spawnSync(process.execPath, [SCRIPT, sha], {
    input: JSON.stringify(runs),
    encoding: "utf8",
  });
  expect(status).toBe(0);
  return stdout;
}

describe("nightly tests", () => {
  it("run the first time", () => {
    expect(run([])).toBe("due=true\n");
  });

  it("run when master has changed since the last run", () => {
    expect(run([{ headSha: "old", conclusion: "success" }])).toBe("due=true\n");
  });

  it.each(["success", "failure"])("are skipped when the last run had the same commit: %s", (conclusion) => {
    expect(
      run([
        // The run that asks.
        { headSha: "new", conclusion: "" },
        { headSha: "new", conclusion },
        { headSha: "old", conclusion: "success" },
      ]),
    ).toBe("due=false\n");
  });

  it("run again when the last run of this commit was cancelled", () => {
    expect(
      run([
        { headSha: "new", conclusion: "cancelled" },
        { headSha: "old", conclusion: "success" },
      ]),
    ).toBe("due=true\n");
  });
});
