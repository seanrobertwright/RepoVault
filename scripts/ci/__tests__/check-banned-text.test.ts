// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/ci/check-banned-text.mjs");
// Spelled in two parts so this file does not contain what it tests for.
const USERNAME = "sea" + "nr";

let repo: string;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "banned-text-"));
  execFileSync("git", ["init", "-q"], { cwd: repo });
});
afterEach(() => rmSync(repo, { recursive: true, force: true, maxRetries: 5 }));

function check(content: string | Buffer, name = "file.txt", tracked = true) {
  writeFileSync(join(repo, name), content);
  if (tracked) execFileSync("git", ["add", "--", name], { cwd: repo, stdio: "pipe" });
  const { status, stderr } = spawnSync(process.execPath, [SCRIPT], {
    cwd: repo,
    encoding: "utf8",
  });
  return { status, stderr };
}

describe("banned-text check", () => {
  it.each([
    ["the replacement character", "broken \uFFFD text"],
    ["a Windows home path", `C:\\Users\\${USERNAME}\\notes`],
    ["a Git Bash home path", `/c/Users/${USERNAME}/notes`],
    ["the username on its own, in any case", `by ${USERNAME.toUpperCase()}`],
    ["the username inside a slug", `C--Users-${USERNAME}--app`],
    ["the personal email", `${USERNAME}obertwright@gmail.com`],
  ])("fails on %s and names the file and line", (_name, text) => {
    const result = check(`first line\n${text}\n`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("file.txt:2");
  });

  it("fails when a tracked file's name holds the username", () => {
    expect(check("fine", `${USERNAME}.txt`).status).toBe(1);
  });

  it("allows the public GitHub account name, which repository URLs need", () => {
    const text = `https://github.com/${USERNAME}obertwright/RepoVault`;
    expect(check(text)).toEqual({ status: 0, stderr: "" });
  });

  it("with --staged, checks what will be committed, not the working tree", () => {
    const staged = () =>
      spawnSync(process.execPath, [SCRIPT, "--staged"], { cwd: repo, encoding: "utf8" });

    check(`by ${USERNAME}\n`);
    writeFileSync(join(repo, "file.txt"), "cleaned up, but not staged");
    expect(staged().status).toBe(1);
    expect(staged().stderr).toContain("file.txt:1");

    check("clean");
    writeFileSync(join(repo, "file.txt"), `by ${USERNAME}, not staged`);
    expect(staged()).toMatchObject({ status: 0, stderr: "" });
  });

  it("ignores untracked and binary files", () => {
    expect(check(USERNAME, "untracked.txt", false).status).toBe(0);
    expect(check(Buffer.from(`\0${USERNAME}`), "image.bin").status).toBe(0);
  });
});
