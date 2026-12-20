// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/release/check-tag.mjs");

/** What `gh api repos/{repo}/commits/{sha}/check-runs?check_name=ci-ok` prints. */
type CheckRun = { name: string; status: string; conclusion: string | null; started_at: string };
const passed: CheckRun = {
  name: "ci-ok",
  status: "completed",
  conclusion: "success",
  started_at: "2026-12-18T10:00:00Z",
};
const runs = (...check_runs: CheckRun[]) => ({ total_count: check_runs.length, check_runs });

let repo: string;
let onMaster: string;
let offMaster: string;

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" }).trim();

function commit(version: string) {
  writeFileSync(
    join(repo, "Cargo.toml"),
    `[workspace]\nmembers = ["crates/core"]\n\n[workspace.package]\nversion = "${version}"\nedition = "2024"\n`,
  );
  git("add", "Cargo.toml");
  git("commit", "-q", "--allow-empty", "-m", `Version ${version}`);
  return git("rev-parse", "HEAD");
}

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "check-tag-"));
  git("init", "-q", "-b", "master");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  onMaster = commit("2.0.0");
  git("checkout", "-q", "-b", "side");
  offMaster = commit("2.0.0");
  git("checkout", "-q", "master");
  // Git is slow to start on Windows.
}, 60_000);

afterAll(() => rmSync(repo, { recursive: true, force: true }));

function check(tag: string, sha: string, checks: unknown = runs(passed)) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [SCRIPT, tag, sha, "--master", "master"],
    { cwd: repo, input: JSON.stringify(checks), encoding: "utf8" },
  );
  return { status, stdout, stderr };
}

describe("a version tag", () => {
  it("starts a release when it matches the Cargo version, on master, with ci-ok passed", () => {
    const { status, stdout } = check("v2.0.0", onMaster);
    expect(status).toBe(0);
    expect(stdout).toBe("version=2.0.0\ntrial=false\nimage-tag=2.0.0-candidate\n");
  });

  it.each(["v2.0.1", "v1.9.9"])("is refused when it doesn't match the Cargo version: %s", (tag) => {
    const { status, stderr } = check(tag, onMaster);
    expect(status).toBe(1);
    expect(stderr).toContain("2.0.0");
  });

  it.each(["2.0.0", "v2.0", "v2.0.0-rc.1", "v02.0.0", "v2.0.0 ", "release-2.0.0"])("is refused when it isn't a version tag: %j", (tag) => {
    const { status, stderr } = check(tag, onMaster);
    expect(status).toBe(1);
    expect(stderr).toMatch(/vX\.Y\.Z/);
  });

  it("is refused when its commit isn't on master", () => {
    const { status, stderr } = check("v2.0.0", offMaster);
    expect(status).toBe(1);
    expect(stderr).toContain("master");
  });

  it("is refused when its commit doesn't exist", () => {
    expect(check("v2.0.0", "0".repeat(40)).status).toBe(1);
  });

  it.each<[string, unknown]>([
    ["ci-ok never ran", runs()],
    ["ci-ok failed", runs({ ...passed, conclusion: "failure" })],
    ["ci-ok is still running", runs({ ...passed, status: "in_progress", conclusion: null })],
    ["only another check passed", runs({ ...passed, name: "frontend" })],
    [
      "ci-ok failed when it ran again",
      runs(passed, { ...passed, conclusion: "failure", started_at: "2026-12-18T11:00:00Z" }),
    ],
    ["the list is unreadable", null],
  ])("is refused when %s", (_name, checks) => {
    const { status, stderr } = check("v2.0.0", onMaster, checks);
    expect(status).toBe(1);
    expect(stderr).toContain("ci-ok");
  });

  it("starts a release when ci-ok passed on a later run", () => {
    const failed = { ...passed, conclusion: "failure", started_at: "2026-12-18T09:00:00Z" };
    expect(check("v2.0.0", onMaster, runs(failed, passed)).status).toBe(0);
  });
});

describe("a trial tag", () => {
  it("makes a trial of the Cargo version, under its own image tag", () => {
    const { status, stdout } = check("v2.0.0-trial.3", onMaster);
    expect(status).toBe(0);
    expect(stdout).toBe("version=2.0.0\ntrial=true\nimage-tag=2.0.0-trial.3-candidate\n");
  });

  it("is refused when its version doesn't match the Cargo version", () => {
    expect(check("v2.0.1-trial.1", onMaster).status).toBe(1);
  });

  it("is refused off master, like a release", () => {
    expect(check("v2.0.0-trial.1", offMaster).status).toBe(1);
  });
});
