// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm, mkdir } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { scanExecutables } from "../executables";

describe("scanExecutables", () => {
  let testDir: string;
  beforeEach(async () => { testDir = await mkdtemp(join(tmpdir(), "exec-test-")); });
  afterEach(async () => { await rm(testDir, { recursive: true, force: true }); });

  it("detects postinstall scripts in package.json", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({
      name: "test", scripts: { postinstall: "node setup.js" },
    }));
    const findings = await scanExecutables(testDir);
    expect(findings.some((f) => f.severity === "high" && f.message.includes("postinstall"))).toBe(true);
  });

  it("detects preinstall scripts in package.json", async () => {
    // Payload is intentionally benign: real-time AV (Windows Defender) locks a
    // freshly-written temp file whose contents look like live malware
    // (e.g. "curl http://… | bash"), making the scanner's read fail with UNKNOWN.
    // This test only asserts that a preinstall hook is detected, not its command.
    await writeFile(join(testDir, "package.json"), JSON.stringify({
      name: "test", scripts: { preinstall: "node ./scripts/setup.js" },
    }));
    const findings = await scanExecutables(testDir);
    expect(findings.some((f) => f.message.includes("preinstall"))).toBe(true);
  });

  it("returns empty for clean package.json", async () => {
    await writeFile(join(testDir, "package.json"), JSON.stringify({
      name: "test", scripts: { build: "tsc", start: "node index.js" },
    }));
    const findings = await scanExecutables(testDir);
    expect(findings.filter((f) => f.severity !== "info")).toHaveLength(0);
  });
});
