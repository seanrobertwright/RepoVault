// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanLicense } from "../license";

describe("scanLicense", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "license-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects MIT license", async () => {
    await writeFile(join(testDir, "LICENSE"), "MIT License\n\nCopyright (c) 2024 Test");
    const findings = await scanLicense(testDir);
    expect(findings.some((f) => f.severity === "info" && f.message.includes("MIT"))).toBe(true);
  });

  it("flags missing LICENSE file as high", async () => {
    await writeFile(join(testDir, "index.ts"), "export {};");
    const findings = await scanLicense(testDir);
    expect(findings.some((f) => f.severity === "high" && f.message.includes("No license"))).toBe(true);
  });

  it("detects SECURITY.md as positive signal", async () => {
    await writeFile(join(testDir, "LICENSE"), "MIT License\nCopyright 2024");
    await writeFile(join(testDir, "SECURITY.md"), "# Security Policy\nReport issues to...");
    const findings = await scanLicense(testDir);
    expect(findings.some((f) => f.severity === "info" && f.message.includes("SECURITY.md"))).toBe(true);
  });
});
