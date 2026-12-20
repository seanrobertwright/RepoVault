#!/usr/bin/env node
// Decides whether Publish may release a version. It may only when:
//
// - it runs on a release tag, `refs/tags/vX.Y.Z`. A trial is never published.
// - the owner ticked every item of the checklist, given as the workflow's inputs in
//   INPUTS, as `toJSON(inputs)` writes them.
// - the release tests of this tag are recorded as passed: the tagged commit's newest
//   status named `release-tests/vX.Y.Z` is `success`. Reads the commit's statuses on
//   standard input, as `gh api repos/{repo}/commits/{ref}/status` prints them. The release
//   workflow sets that status (scripts/release/release-tests.mjs). A trial of the same
//   commit sets its own, `release-tests/vX.Y.Z-trial.N`, which doesn't count.
//
// Prints `version` in the format of GITHUB_OUTPUT, or fails and says why.
//
// Usage: gh api ... | INPUTS='{...}' node scripts/release/publish-check.mjs <ref>
import { readFileSync } from "node:fs";
import { releaseTestsContext } from "./release-tests-status.mjs";

/** What the owner checks by hand before each release, as the workflow names its inputs. */
const CHECKLIST = [
  "signed-in-with-github",
  "chatted-with-each-ai-provider",
  "updated-and-restarted",
  "saw-a-notification",
  "checked-the-installer",
];

const problems = [];

const [ref] = process.argv.slice(2);
const version = /^refs\/tags\/v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/.exec(ref ?? "")?.[1];
if (!version) {
  problems.push(`${JSON.stringify(ref)} is not a release tag. Run Publish on the tag vX.Y.Z.`);
}

let inputs = {};
try {
  inputs = JSON.parse(process.env.INPUTS ?? "") ?? {};
} catch {
  // Every item then counts as not ticked.
}
for (const item of CHECKLIST) {
  if (inputs[item] !== true && inputs[item] !== "true") problems.push(`The checklist item ${item} isn't ticked.`);
}

let statuses = [];
try {
  const combined = JSON.parse(readFileSync(0, "utf8"));
  if (Array.isArray(combined?.statuses)) statuses = combined.statuses;
} catch {
  // No statuses, so the release tests count as not run.
}
/** The commit status that the release tests of this tag set. */
const RELEASE_TESTS = releaseTestsContext(ref?.replace(/^refs\/tags\//, ""));
// GitHub lists only the newest status of each context.
const tests = statuses.find((status) => status?.context === RELEASE_TESTS);
if (tests?.state !== "success") {
  problems.push(
    tests
      ? `The ${RELEASE_TESTS} status of this commit is ${tests.state}, not success.`
      : `The ${RELEASE_TESTS} status of this commit was never set, so the release tests haven't passed.`,
  );
}

if (problems.length) {
  console.error(`Not published:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  process.exit(1);
}
console.log(`version=${version}`);
