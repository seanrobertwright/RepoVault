#!/usr/bin/env node
// Fails when a tracked file holds text that must never be committed: the Unicode
// replacement character (a sign of a broken encoding), or the owner's personal
// username or email. The username covers home-folder paths on every platform.
// The public GitHub account name is allowed, because repository URLs need it.
//
// Usage: node scripts/ci/check-banned-text.mjs
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";

// Assembled from parts so this file passes its own check.
const USERNAME = ["sea", "nr"].join("");

const BANNED = [
  { name: "U+FFFD replacement character", pattern: /\uFFFD/ },
  {
    name: "personal username or path",
    pattern: new RegExp(`(?<![a-z0-9])${USERNAME}(?![a-z0-9])`, "i"),
  },
  {
    name: "personal email",
    pattern: new RegExp(`${USERNAME}obertwright@gmail\\.com`, "i"),
  },
];

const problems = [];

function check(text, location) {
  for (const { name, pattern } of BANNED) {
    if (pattern.test(text)) problems.push(`${location}: ${name}`);
  }
}

const files = execFileSync("git", ["ls-files", "-z"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\0")
  .filter(Boolean);

for (const file of files) {
  check(file, file);
  // Skips files deleted from the working tree, symlinks and submodules.
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
  const content = readFileSync(file);
  if (content.includes(0)) continue; // binary
  content
    .toString("utf8")
    .split("\n")
    .forEach((line, index) => check(line, `${file}:${index + 1}`));
}

if (problems.length > 0) {
  console.error(`Banned text found:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`No banned text in ${files.length} tracked files.`);
