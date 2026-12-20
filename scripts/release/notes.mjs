#!/usr/bin/env node
// The first draft of a release's notes: the pull requests merged since the last release.
// The owner edits them in the draft before publishing. Reads merged pull requests on
// standard input, as `gh pr list --state merged --json number,title,mergeCommit` prints
// them, and keeps the ones whose merge commit is between the last release tag and
// <commit>. Trial tags don't count as releases. Prints Markdown.
//
// Usage: gh pr list ... | node scripts/release/notes.mjs <commit>
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [commit] = process.argv.slice(2);
if (!commit) throw new Error("Name the commit to release.");

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** The newest release tag before <commit>, or undefined for the first release. */
function lastRelease() {
  try {
    return git(
      "describe", "--tags", "--abbrev=0",
      "--match", "v[0-9]*.[0-9]*.[0-9]*", "--exclude", "*-*",
      `${commit}^`,
    );
  } catch {
    return undefined;
  }
}

const pullRequests = JSON.parse(readFileSync(0, "utf8"));
if (!Array.isArray(pullRequests)) throw new Error("Expected a list of pull requests.");

const last = lastRelease();
const range = last ? `${last}..${commit}` : commit;
const order = git("rev-list", "--reverse", range).split("\n").filter(Boolean);
const position = new Map(order.map((sha, index) => [sha, index]));

const merged = pullRequests
  .filter(({ mergeCommit }) => position.has(mergeCommit?.oid))
  .sort((a, b) => position.get(a.mergeCommit.oid) - position.get(b.mergeCommit.oid));

const heading = last ? `## What's changed since ${last.slice(1)}` : "## What's changed";
const lines = merged.length
  ? merged.map(({ number, title }) => `- ${title.trim()} (#${number})`)
  : ["- No pull requests were merged."];
console.log(`${heading}\n\n${lines.join("\n")}`);
