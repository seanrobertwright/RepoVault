#!/usr/bin/env node
// Decides whether the nightly tests have something new to test. Reads the latest runs
// of the nightly workflow on standard input, newest first, and prints `due=true|false`
// in the format of GITHUB_OUTPUT. They are due unless the last run that finished was
// for the same commit. A cancelled run did not finish.
//
// Usage: gh run list --workflow nightly.yml --json headSha,conclusion | node scripts/ci/nightly-due.mjs <commit>
import { readFileSync } from "node:fs";

const [commit] = process.argv.slice(2);
if (!commit) throw new Error("Name the commit to test.");

const runs = JSON.parse(readFileSync(0, "utf8"));
const last = runs.find(({ conclusion }) => conclusion === "success" || conclusion === "failure");

console.log(`due=${last?.headSha !== commit}`);
