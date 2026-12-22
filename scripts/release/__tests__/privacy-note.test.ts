// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/release/privacy-note.mjs");
const NOTE = "RepoVault runs on your own computer.\n\n## What stays with you\n\n- Your database.\n";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** Runs the check on the app's note and the releases repo's copy, as files. */
function check(app: string, published: string) {
  const folder = mkdtempSync(join(tmpdir(), "privacy-note-"));
  folders.push(folder);
  writeFileSync(join(folder, "app.md"), app);
  writeFileSync(join(folder, "published.md"), published);
  const { status: code, stdout, stderr } = spawnSync(
    process.execPath,
    [SCRIPT, join(folder, "app.md"), join(folder, "published.md")],
    { encoding: "utf8" },
  );
  return { code, stdout, stderr };
}

describe("the privacy note in the releases repo", () => {
  it("passes when it is the app's note", () => {
    expect(check(NOTE, NOTE).code).toBe(0);
  });

  it("passes when only line endings, a byte-order mark or the final newline differ", () => {
    const published = `\uFEFF${NOTE.replaceAll("\n", "\r\n").trimEnd()}`;
    expect(check(NOTE, published).code).toBe(0);
  });

  it("fails when the text differs, and names the first line that does", () => {
    const { code, stderr } = check(NOTE, NOTE.replace("Your database.", "Your files."));
    expect(code).toBe(1);
    expect(stderr).toContain("isn't the app's privacy note");
    expect(stderr).toContain("line 5");
    expect(stderr).toContain("src/components/about/privacy-note.md");
  });

  it("fails when it is empty", () => {
    const { code, stderr } = check(NOTE, "");
    expect(code).toBe(1);
    expect(stderr).toContain("isn't the app's privacy note");
  });
});
