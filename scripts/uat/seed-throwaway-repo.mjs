#!/usr/bin/env node
/**
 * 24-07 DESTRUCTIVE-UAT helper (D-18) — create / rewrite (force-push) / cleanup a
 * FRESH, DISPOSABLE GitHub repo so the force-push-reconciliation and
 * kill-mid-sync scenarios (Task 3) are repeatable and SAFE.
 *
 * SAFETY CONTRACT (do not weaken):
 *   - This script NEVER accepts an arbitrary target repo. It only ever acts on a
 *     repo whose name starts with the throwaway prefix `repovault-uat-throwaway-`.
 *   - The destructive `--rewrite` (git push --force) mode HARD-REFUSES any target
 *     whose name does not match that prefix guard.
 *   - It NEVER hardcodes, reads, or prints a GitHub token / PAT. It relies solely
 *     on ambient `gh` CLI auth (`gh auth status` must be green) and the local
 *     `git` config. No fixture token is ever used.
 *
 * Cross-platform: pure Node (node:child_process / node:fs / node:os), no bash
 * dependency — runs the same on Windows, macOS, and Linux.
 *
 * Usage:
 *   node scripts/uat/seed-throwaway-repo.mjs                 # create + seed a fresh throwaway repo
 *   node scripts/uat/seed-throwaway-repo.mjs --rewrite <name>  # amend tip + git push --force (throwaway-prefixed name only)
 *   node scripts/uat/seed-throwaway-repo.mjs --cleanup <name>  # gh repo delete (throwaway-prefixed name only)
 *
 * For --rewrite / --cleanup you may omit <name>; the script will use the most
 * recent repo it created (recorded in scripts/uat/.last-throwaway) if present.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PREFIX = "repovault-uat-throwaway-";
const HERE = dirname(fileURLToPath(import.meta.url));
const LAST_FILE = join(HERE, ".last-throwaway");

/** Run a command, inheriting stdio for `gh`/`git` interactive auth prompts. */
function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    stdio: opts.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf8",
    ...opts,
  });
  if (res.error) {
    throw new Error(`Failed to spawn ${cmd}: ${res.error.message}`);
  }
  if (res.status !== 0 && !opts.allowFail) {
    const detail = opts.capture ? (res.stderr || res.stdout || "").trim() : "";
    throw new Error(`${cmd} ${args.join(" ")} exited ${res.status}${detail ? `\n${detail}` : ""}`);
  }
  return (res.stdout || "").trim();
}

/** Fail closed unless `gh` is installed AND authenticated. */
function assertGhAuth() {
  try {
    run("gh", ["auth", "status"], { capture: true });
  } catch (err) {
    console.error(
      "\nERROR: `gh` CLI is not authenticated (or not installed).\n" +
        "Run `gh auth status` — you must be logged in before this destructive UAT helper will run.\n" +
        "This script relies solely on ambient gh auth; it never reads a token from a fixture.\n"
    );
    throw err;
  }
}

/** The one and only guard: refuse to touch anything not created by this tool. */
function assertThrowawayName(name) {
  if (!name || !name.startsWith(PREFIX)) {
    console.error(
      `\nREFUSING TO ACT: "${name ?? "(none)"}" is not a throwaway repo.\n` +
        `Destructive actions only run against a repo whose name starts with "${PREFIX}".\n` +
        "Never force-push or delete a repo that matters (D-18).\n"
    );
    process.exit(2);
  }
}

function ghLogin() {
  // Resolve the authenticated account login WITHOUT printing any token.
  return run("gh", ["api", "user", "--jq", ".login"], { capture: true });
}

function readLast() {
  return existsSync(LAST_FILE) ? readFileSync(LAST_FILE, "utf8").trim() : "";
}

// ---------------------------------------------------------------------------
// create (default): fresh private throwaway repo, ~8 commits on main + a feature branch
// ---------------------------------------------------------------------------
function create() {
  assertGhAuth();
  const login = ghLogin();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace(/[TZ]/g, "");
  const name = `${PREFIX}${stamp}`;
  const fullName = `${login}/${name}`;
  assertThrowawayName(name);

  console.log(`\nCreating fresh PRIVATE throwaway repo: ${fullName}`);
  // --private, no README so our first commit is the root.
  run("gh", ["repo", "create", name, "--private", "--disable-wiki", "--disable-issues"]);

  const work = mkdtempSync(join(tmpdir(), "rv-uat-"));
  try {
    const cloneUrl = `https://github.com/${fullName}.git`;
    run("git", ["init", "-q", "-b", "main", work]);
    const gitIn = (args, opts = {}) => run("git", ["-C", work, ...args], opts);

    // ~8 commits on main, deterministic content, NO real secrets.
    for (let i = 1; i <= 8; i++) {
      writeFileSync(join(work, `file-${i}.txt`), `throwaway UAT commit ${i}\n`);
      gitIn(["add", "."]);
      gitIn(["commit", "-q", "-m", `chore(uat): seed commit ${i}`]);
    }
    // One feature branch off an earlier commit for merge/branch-chip coverage.
    gitIn(["checkout", "-q", "-b", "feature"]);
    writeFileSync(join(work, "feature.txt"), "throwaway UAT feature work\n");
    gitIn(["add", "."]);
    gitIn(["commit", "-q", "-m", "feat(uat): feature branch commit"]);
    gitIn(["checkout", "-q", "main"]);

    gitIn(["remote", "add", "origin", cloneUrl]);
    gitIn(["push", "-q", "-u", "origin", "main"]);
    gitIn(["push", "-q", "-u", "origin", "feature"]);

    writeFileSync(LAST_FILE, fullName + "\n");
    console.log("\n✔ Throwaway repo created and seeded.");
    console.log(`  Full name : ${fullName}`);
    console.log(`  Clone URL : ${cloneUrl}`);
    console.log(`  Branches  : main (8 commits), feature (1 commit)`);
    console.log("\nNext: connect + sync this repo in RepoVault, open its graph, then run:");
    console.log(`  node scripts/uat/seed-throwaway-repo.mjs --rewrite ${fullName}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// --rewrite: amend the tip on main and git push --force (throwaway repo ONLY)
// ---------------------------------------------------------------------------
function rewrite(target) {
  assertGhAuth();
  const fullName = target || readLast();
  const name = fullName.includes("/") ? fullName.split("/")[1] : fullName;
  assertThrowawayName(name); // hard refuse non-throwaway targets before ANY force-push

  const cloneUrl = `https://github.com/${fullName}.git`;
  console.log(`\nREWRITE (force-push) target: ${fullName}`);
  console.log("This rewrites history on the throwaway repo and force-pushes.\n");

  const work = mkdtempSync(join(tmpdir(), "rv-uat-rw-"));
  try {
    run("git", ["clone", "-q", "--branch", "main", cloneUrl, work]);
    const gitIn = (args) => run("git", ["-C", work, ...args]);

    // Rewrite the last few commits: amend the tip message + add a divergent commit,
    // producing pre-force commits that become unreachable after the force-push.
    gitIn(["commit", "-q", "--amend", "-m", "chore(uat): REWRITTEN tip (force-push UAT)"]);
    writeFileSync(join(work, "rewritten.txt"), "post-rewrite divergent content\n");
    gitIn(["add", "."]);
    gitIn(["commit", "-q", "-m", "chore(uat): divergent commit after rewrite"]);

    gitIn(["push", "--force", "-q", "origin", "main"]);
    console.log("\n✔ Force-pushed rewritten history to the throwaway repo's main.");
    console.log("Now trigger a Refresh sync in RepoVault and verify the pre-force");
    console.log("commits are flagged unreachable (NOT deleted) and ghost when the");
    console.log('"Show rewritten history" toggle is ON.');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// --cleanup: gh repo delete (throwaway repo ONLY)
// ---------------------------------------------------------------------------
function cleanup(target) {
  assertGhAuth();
  const fullName = target || readLast();
  const name = fullName.includes("/") ? fullName.split("/")[1] : fullName;
  assertThrowawayName(name);

  console.log(`\nDeleting throwaway repo: ${fullName}`);
  run("gh", ["repo", "delete", fullName, "--yes"]);
  if (readLast() === fullName || readLast() === fullName + "\n") {
    rmSync(LAST_FILE, { force: true });
  }
  console.log("✔ Throwaway repo deleted.");
}

// ---------------------------------------------------------------------------
// dispatch
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const mode = argv.find((a) => a.startsWith("--")) ?? "--create";
const positional = argv.find((a) => !a.startsWith("--"));

try {
  switch (mode) {
    case "--create":
      create();
      break;
    case "--rewrite":
      rewrite(positional);
      break;
    case "--cleanup":
      cleanup(positional);
      break;
    default:
      console.error(`Unknown mode: ${mode}. Use (default) / --rewrite / --cleanup.`);
      process.exit(1);
  }
} catch (err) {
  console.error(`\n${err.message}`);
  process.exit(1);
}
