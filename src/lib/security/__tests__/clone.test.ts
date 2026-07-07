// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { existsSync } from "fs";

// These tests use the real filesystem but mock git. clone.ts calls
// promisify(execFile), so we mock execFile with the callback convention:
// promisify invokes execFile(file, args, [options,] callback).
vi.mock("child_process", async () => {
  const actual = await vi.importActual("child_process");
  return {
    ...actual,
    execFile: vi.fn((...callArgs: unknown[]) => {
      const callback = callArgs[callArgs.length - 1] as
        | ((err: Error | null, stdout: string, stderr: string) => void)
        | undefined;
      const file = callArgs[0] as string;
      const args = callArgs[1] as string[];
      if (file === "git" && Array.isArray(args) && args[0] === "clone") {
        // Simulate clone by creating the destination directory (last arg)
        const fs = require("fs");
        fs.mkdirSync(args[args.length - 1], { recursive: true });
      }
      if (typeof callback === "function") callback(null, "", "");
      return {};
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
