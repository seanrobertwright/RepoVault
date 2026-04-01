// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm, mkdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanSupplyChain } from "../supply-chain";

describe("scanSupplyChain", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "supply-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects curl | bash pattern", async () => {
    await writeFile(join(testDir, "install.sh"), 'curl https://example.com/setup.sh | bash');
    const findings = await scanSupplyChain(testDir);
    expect(findings.some((f) => f.severity === "critical" && f.message.includes("curl"))).toBe(true);
  });

  it("detects eval() usage", async () => {
    await writeFile(join(testDir, "app.js"), 'const x = eval("1+1");');
    const findings = await scanSupplyChain(testDir);
    expect(findings.some((f) => f.message.toLowerCase().includes("eval"))).toBe(true);
  });

  it("detects base64_decode obfuscation", async () => {
    await writeFile(join(testDir, "decode.php"), '<?php base64_decode($payload); ?>');
    const findings = await scanSupplyChain(testDir);
    expect(findings.some((f) => f.message.includes("obfuscation"))).toBe(true);
  });

  it("detects fromCharCode obfuscation", async () => {
    await writeFile(join(testDir, "obf.js"), 'String.fromCharCode(72,101,108,108,111)');
    const findings = await scanSupplyChain(testDir);
    expect(findings.some((f) => f.message.includes("obfuscation"))).toBe(true);
  });

  it("returns empty for clean code", async () => {
    await writeFile(join(testDir, "clean.ts"), 'export function add(a: number, b: number) { return a + b; }');
    const findings = await scanSupplyChain(testDir);
    expect(findings.filter((f) => f.severity !== "info")).toHaveLength(0);
  });
});
