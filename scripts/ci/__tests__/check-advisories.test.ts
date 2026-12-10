// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/ci/check-advisories.mjs");
const dir = mkdtempSync(join(tmpdir(), "advisories-"));
const baseline = join(dir, "known.json");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** An `npm audit --json` report holding one advisory per entry. */
function report(...advisories: Array<{ id: string; severity: string }>) {
  return JSON.stringify({
    auditReportVersion: 2,
    vulnerabilities: {
      direct: { via: ["nested"] },
      nested: {
        via: advisories.map(({ id, severity }) => ({
          name: "nested",
          severity,
          title: "Something bad",
          url: `https://github.com/advisories/${id}`,
        })),
      },
    },
  });
}

function check(input: string, known: Record<string, string> = {}) {
  writeFileSync(baseline, JSON.stringify(known));
  return spawnSync(process.execPath, [SCRIPT, baseline], { input, encoding: "utf8" });
}

describe("dependency advisories", () => {
  it.each(["high", "critical"])("fails on a new %s advisory and names it", (severity) => {
    const result = check(report({ id: "GHSA-new", severity }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("GHSA-new");
    expect(result.stderr).toContain("nested");
  });

  it("passes when the advisory is already known", () => {
    const result = check(report({ id: "GHSA-old", severity: "critical" }), {
      "GHSA-old": "nested",
    });
    expect(result.status).toBe(0);
  });

  it("does not fail on moderate or low advisories", () => {
    const result = check(
      report({ id: "GHSA-a", severity: "moderate" }, { id: "GHSA-b", severity: "low" }),
    );
    expect(result.status).toBe(0);
  });

  it("lists known advisories that no longer apply, without failing", () => {
    const result = check(report(), { "GHSA-gone": "nested" });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("GHSA-gone");
  });

  it.each([
    ["empty output", ""],
    ["a registry error", '{"message":"request failed","error":{"code":"ENOTFOUND"}}'],
  ])("fails when the audit itself failed: %s", (_name, input) => {
    expect(check(input).status).toBe(1);
  });
});
