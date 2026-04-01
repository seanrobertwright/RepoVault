// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, mkdir, rm } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanSecrets } from "../secrets";

describe("scanSecrets", () => {
  let testDir: string;

  beforeEach(async () => {
    testDir = await mkdtemp(join(tmpdir(), "secrets-test-"));
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it("detects .env files with secrets", async () => {
    await writeFile(join(testDir, ".env"), "AWS_ACCESS_KEY_ID=AKIA3EXAMPLEKEYXXXXX\nDB_PASSWORD=secret123");
    const findings = await scanSecrets(testDir);
    expect(findings.some((f) => f.severity === "critical" && f.message.includes("AWS"))).toBe(true);
  });

  it("ignores .env.example files", async () => {
    await writeFile(join(testDir, ".env.example"), "AWS_ACCESS_KEY_ID=your-key-here");
    const findings = await scanSecrets(testDir);
    expect(findings.filter((f) => f.severity === "critical")).toHaveLength(0);
  });

  it("detects private key files", async () => {
    await mkdir(join(testDir, "certs"), { recursive: true });
    await writeFile(join(testDir, "certs", "server.key"), "-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAK...");
    const findings = await scanSecrets(testDir);
    expect(findings.some((f) => f.severity === "critical" && f.message.toLowerCase().includes("private key"))).toBe(true);
  });

  it("detects API key patterns in source code", async () => {
    await mkdir(join(testDir, "src"), { recursive: true });
    await writeFile(join(testDir, "src", "config.ts"), 'const apiKey = "sk_live_51H7EXAMPLE";');
    const findings = await scanSecrets(testDir);
    expect(findings.some((f) => f.message.toLowerCase().includes("api") || f.message.toLowerCase().includes("key") || f.message.toLowerCase().includes("token"))).toBe(true);
  });

  it("returns empty for clean repo", async () => {
    await writeFile(join(testDir, "index.ts"), 'console.log("hello");');
    const findings = await scanSecrets(testDir);
    const nonInfo = findings.filter((f) => f.severity !== "info");
    expect(nonInfo).toHaveLength(0);
  });
});
