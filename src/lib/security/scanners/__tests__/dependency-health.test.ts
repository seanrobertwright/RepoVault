// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanDependencyHealth } from "../dependency-health";

describe("scanDependencyHealth", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "dep-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects missing lockfile when package.json exists", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({ name: "test", dependencies: { lodash: "^4.0.0" } }));
    const findings = await scanDependencyHealth(testDir);
    expect(findings.some((f) => f.severity === "high" && f.message.includes("lockfile"))).toBe(true);
  });

  it("detects unpinned deps", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({ name: "test", dependencies: { lodash: "^4.0.0", express: "~5.0.0" } }));
    await writeFile(join(testDir, "package-lock.json"), "{}");
    const findings = await scanDependencyHealth(testDir);
    expect(findings.some((f) => f.severity === "medium" && f.message.includes("unpinned"))).toBe(true);
  });

  it("detects git dependencies", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({ name: "test", dependencies: { mylib: "git+https://github.com/x/y.git" } }));
    await writeFile(join(testDir, "package-lock.json"), "{}");
    const findings = await scanDependencyHealth(testDir);
    expect(findings.some((f) => f.severity === "high" && f.message.includes("git"))).toBe(true);
  });

  it("returns info for properly pinned deps", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({ name: "test", dependencies: { lodash: "4.17.21" } }));
    await writeFile(join(testDir, "package-lock.json"), "{}");
    const findings = await scanDependencyHealth(testDir);
    const nonInfo = findings.filter((f) => f.severity !== "info");
    expect(nonInfo).toHaveLength(0);
  });
});
