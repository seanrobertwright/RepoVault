// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm, mkdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanCustomRules } from "../custom-rules";

describe("scanCustomRules", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "custom-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects innerHTML usage", async () => {
    await writeFile(join(testDir, "app.js"), 'el.innerHTML = userInput;');
    const findings = await scanCustomRules(testDir);
    expect(findings.some((f) => f.message.includes("innerHTML"))).toBe(true);
  });

  it("detects dangerouslySetInnerHTML", async () => {
    await writeFile(join(testDir, "comp.tsx"), '<div dangerouslySetInnerHTML={{ __html: data }} />');
    const findings = await scanCustomRules(testDir);
    expect(findings.some((f) => f.message.includes("dangerouslySetInnerHTML"))).toBe(true);
  });

  it("detects SQL string concatenation", async () => {
    await writeFile(join(testDir, "db.ts"), 'const q = "SELECT * FROM users WHERE id = " + userId;');
    const findings = await scanCustomRules(testDir);
    expect(findings.some((f) => f.message.toLowerCase().includes("sql"))).toBe(true);
  });

  it("detects hardcoded http:// URLs", async () => {
    await writeFile(join(testDir, "config.ts"), 'const api = "http://production.example.com/api";');
    const findings = await scanCustomRules(testDir);
    expect(findings.some((f) => f.message.includes("http://"))).toBe(true);
  });

  it("ignores localhost http URLs", async () => {
    await writeFile(join(testDir, "dev.ts"), 'const api = "http://localhost:3000/api";');
    const findings = await scanCustomRules(testDir);
    expect(findings.filter((f) => f.message.includes("http://"))).toHaveLength(0);
  });

  it("returns empty for clean code", async () => {
    await writeFile(join(testDir, "clean.ts"), 'export const x = 1;');
    const findings = await scanCustomRules(testDir);
    expect(findings).toHaveLength(0);
  });
});
