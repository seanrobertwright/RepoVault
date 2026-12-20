// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/release/notes.mjs");

/** What `gh pr list --state merged --json number,title,mergeCommit` prints. */
type PullRequest = { number: number; title: string; mergeCommit: { oid: string } | null };

let repo: string;
const sha: Record<string, string> = {};

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" }).trim();

function commit(name: string) {
  git("commit", "-q", "--allow-empty", "-m", name);
  sha[name] = git("rev-parse", "HEAD");
}

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "notes-"));
  git("init", "-q", "-b", "master");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  commit("first");
  git("tag", "v1.0");
  commit("pr1");
  git("tag", "v1.0.0");
  commit("pr2");
  git("tag", "v1.1.0-trial.1");
  commit("pr3");
  commit("direct");
  git("checkout", "-q", "-b", "side");
  commit("pr4");
  git("checkout", "-q", "master");
  // Git is slow to start on Windows.
}, 60_000);

afterAll(() => rmSync(repo, { recursive: true, force: true }));

const pr = (number: number, title: string, at: string | null): PullRequest => ({
  number,
  title,
  mergeCommit: at ? { oid: sha[at] } : null,
});

function notes(commitName: string, prs: PullRequest[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, sha[commitName]], {
    cwd: repo,
    input: JSON.stringify(prs),
    encoding: "utf8",
  });
  return { status, stdout, stderr };
}

describe("release notes", () => {
  const all = () => [
    pr(4, "On another branch", "pr4"),
    pr(3, "Third change", "pr3"),
    pr(2, "Second change", "pr2"),
    pr(1, "First change", "pr1"),
    pr(5, "Lost its merge commit", null),
  ];

  it("list the pull requests merged since the last release, oldest first, ignoring trials", () => {
    const { status, stdout } = notes("direct", all());
    expect(status).toBe(0);
    expect(stdout).toBe(
      "## What's changed since 1.0.0\n\n- Second change (#2)\n- Third change (#3)\n",
    );
  });

  it("list every merged pull request for the first release", () => {
    const { stdout } = notes("pr1", all());
    expect(stdout).toBe("## What's changed\n\n- First change (#1)\n");
  });

  it("say so when no pull request was merged", () => {
    const { status, stdout } = notes("direct", [pr(4, "On another branch", "pr4")]);
    expect(status).toBe(0);
    expect(stdout).toBe("## What's changed since 1.0.0\n\n- No pull requests were merged.\n");
  });

  it.each(["", "{}", "null"])("fail on an unusable list of pull requests: %j", (input) => {
    const { status } = spawnSync(process.execPath, [SCRIPT, sha.direct], { cwd: repo, input });
    expect(status).toBe(1);
  });
});
