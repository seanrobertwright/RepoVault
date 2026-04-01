// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { existsSync } from "fs";

// These tests use the real filesystem but mock git
vi.mock("child_process", async () => {
  const actual = await vi.importActual("child_process");
  return {
    ...actual,
    execSync: vi.fn().mockImplementation((cmd: string) => {
      if (cmd.includes("git clone")) {
        // Simulate clone by creating directory
        const fs = require("fs");
        const match = cmd.match(/"([^"]+)"\s*$/);
        if (match) fs.mkdirSync(match[1], { recursive: true });
        return Buffer.from("");
      }
      return Buffer.from("0");
    }),
  };
});

import { cloneToQuarantine, cleanupQuarantine } from "../clone";

describe("cloneToQuarantine", () => {
  let quarantineDir: string | null = null;

  afterEach(async () => {
    if (quarantineDir) {
      await cleanupQuarantine(quarantineDir);
      quarantineDir = null;
    }
  });

  it("creates a temp directory for the clone", async () => {
    quarantineDir = await cloneToQuarantine("https://github.com/test/repo.git");
    expect(quarantineDir).toBeTruthy();
    expect(existsSync(quarantineDir)).toBe(true);
  });

  it("cleans up the quarantine directory", async () => {
    quarantineDir = await cloneToQuarantine("https://github.com/test/repo.git");
    const dir = quarantineDir;
    await cleanupQuarantine(dir);
    quarantineDir = null;
    expect(existsSync(dir)).toBe(false);
  });
});
