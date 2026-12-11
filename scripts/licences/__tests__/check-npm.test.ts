// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/licences/check-npm.mjs");
const dir = mkdtempSync(join(tmpdir(), "licences-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

interface Exception {
  licence: string | null;
  reason?: string;
}

/** Checks a lock file with these packages against an allowlist of MIT and Apache-2.0. */
function check(packages: Record<string, { license?: string }>, npm: Record<string, Exception> = {}) {
  const lock = join(dir, "package-lock.json");
  const policy = join(dir, "policy.json");
  writeFileSync(lock, JSON.stringify({ packages: { "": { name: "app" }, ...packages } }));
  writeFileSync(policy, JSON.stringify({ allowed: ["MIT", "Apache-2.0"], exceptions: { npm } }));
  return spawnSync(process.execPath, [SCRIPT, lock, policy], { encoding: "utf8" });
}

describe("licences of npm packages", () => {
  it.each([
    "MIT",
    "(MIT OR GPL-3.0-or-later)",
    "GPL-2.0-only OR (MIT AND Apache-2.0)",
    "Apache-2.0 AND MIT",
    "GPL-3.0-only AND MIT OR MIT",
  ])("accepts %s", (license) => {
    expect(check({ "node_modules/good": { license } }).status).toBe(0);
  });

  it.each([
    "GPL-3.0-or-later",
    "MIT AND LGPL-3.0-or-later",
    "MIT AND (GPL-2.0-only OR LGPL-2.1-only)",
    "Apache-2.0 WITH LLVM-exception",
    "SEE LICENSE IN LICENSE.md",
    "MIT OR",
    "(MIT",
    "",
  ])("refuses %s, and names the package", (license) => {
    const result = check({ "node_modules/@scope/bad": { license } });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("@scope/bad");
  });

  it("refuses a package that names no licence", () => {
    const result = check({ "node_modules/a/node_modules/silent": {} });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("silent");
  });

  const lgpl = { "node_modules/@img/vips-linux": { license: "LGPL-3.0-or-later" } };

  it("accepts an exception that gives a reason, also for a group of packages", () => {
    const reason = "Only the server loads it.";
    for (const name of ["@img/vips-linux", "@img/vips-*"]) {
      expect(check(lgpl, { [name]: { licence: "LGPL-3.0-or-later", reason } }).status).toBe(0);
    }
    expect(check({ "node_modules/silent": {} }, { silent: { licence: null, reason } }).status).toBe(0);
  });

  it("refuses an exception without a reason, or for another licence or package", () => {
    const reason = "Only the server loads it.";
    const tooWeak: Record<string, Exception>[] = [
      { "@img/vips-linux": { licence: "LGPL-3.0-or-later" } },
      { "@img/vips-linux": { licence: "LGPL-3.0-or-later", reason: " " } },
      { "@img/vips-linux": { licence: "MPL-2.0", reason } },
      { "@img/vips": { licence: "LGPL-3.0-or-later", reason } },
    ];
    for (const exceptions of tooWeak) {
      const result = check(lgpl, exceptions);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("@img/vips-linux");
    }
  });

  it("refuses an exception that nothing needs any more", () => {
    const result = check({}, { gone: { licence: "MPL-2.0", reason: "A build tool." } });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("gone");
  });

  it("fails when the file isn't a lock file", () => {
    writeFileSync(join(dir, "empty.json"), "{}");
    const policy = resolve("scripts/licences/policy.json");
    const result = spawnSync(process.execPath, [SCRIPT, join(dir, "empty.json"), policy], { encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("not a package-lock.json");
  });
});

it("accepts every package this repo installs", () => {
  const files = ["package-lock.json", "scripts/licences/policy.json"].map((file) => resolve(file));
  const result = spawnSync(process.execPath, [SCRIPT, ...files], { encoding: "utf8" });
  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
});
