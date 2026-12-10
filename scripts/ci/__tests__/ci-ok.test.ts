// @vitest-environment node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/ci/ci-ok.mjs");

type Result = "success" | "failure" | "cancelled" | "skipped";

/** Runs the gate on a `needs` context like the one GitHub Actions provides. */
function gate(changes: Result, frontendNeeded: string, frontend: Result, hygiene: Result) {
  const needs = {
    changes: {
      result: changes,
      outputs: changes === "success" ? { frontend: frontendNeeded } : {},
    },
    frontend: { result: frontend, outputs: {} },
    hygiene: { result: hygiene, outputs: {} },
  };
  return spawnSync(process.execPath, [SCRIPT], {
    input: JSON.stringify(needs),
    encoding: "utf8",
  }).status;
}

describe("ci-ok", () => {
  it("passes when every job passed", () => {
    expect(gate("success", "true", "success", "success")).toBe(0);
  });

  it("passes when a job was skipped because the change did not need it", () => {
    expect(gate("success", "false", "skipped", "success")).toBe(0);
  });

  it.each<[string, Result, string, Result, Result]>([
    ["a needed job failed", "success", "true", "failure", "success"],
    ["a needed job was cancelled", "success", "true", "cancelled", "success"],
    ["a needed job was skipped", "success", "true", "skipped", "success"],
    ["an unneeded job ran and failed", "success", "false", "failure", "success"],
    ["hygiene failed", "success", "false", "skipped", "failure"],
    ["hygiene was skipped", "success", "true", "success", "skipped"],
    ["the changes job failed, skipping the rest", "failure", "", "skipped", "success"],
  ])("fails when %s", (_name, changes, needed, frontend, hygiene) => {
    expect(gate(changes, needed, frontend, hygiene)).toBe(1);
  });

  it.each(["", "{}", "null"])("fails on an unusable job list: %j", (input) => {
    const { status } = spawnSync(process.execPath, [SCRIPT], { input });
    expect(status).toBe(1);
  });
});
