#!/usr/bin/env node
// Records the result of a tag's release tests as a commit status, which Publish reads
// (publish-check.mjs). Reads the `needs` context of the job that records it as JSON on
// standard input, and prints the status, as `gh api repos/{repo}/statuses/{sha}` takes it.
//
// The status is `success` only when every release test passed. One that failed, was
// cancelled, was skipped or isn't in `needs` at all makes it `failure`, and then this
// script ends with code 1 after printing it.
//
// Its context is `release-tests/<tag>` (release-tests-status.mjs), so a trial of the same
// commit never stands in for the release.
//
// With --pending, it prints the status that marks the tests as running, and reads nothing.
//
// Usage: node scripts/release/release-tests.mjs <tag> <run url> [--pending] < needs.json
import { readFileSync } from "node:fs";
import { RELEASE_TEST_JOBS, releaseTestsContext } from "./release-tests-status.mjs";

/** GitHub's limit for a status's description. */
const DESCRIPTION_LIMIT = 140;

const [tag, url, flag] = process.argv.slice(2);

/** Prints the status for `tag`. */
const print = (state, description) =>
  console.log(JSON.stringify({ state, context: releaseTestsContext(tag), description, target_url: url }));

if (flag === "--pending") {
  print("pending", "The release tests are running.");
  process.exit(0);
}

let needs = {};
try {
  const read = JSON.parse(readFileSync(0, "utf8"));
  if (read && typeof read === "object" && !Array.isArray(read)) needs = read;
} catch {
  // Every job then counts as never run.
}

const failed = RELEASE_TEST_JOBS.map((job) => [job, Object.hasOwn(needs, job) ? needs[job]?.result : undefined])
  .filter(([, result]) => result !== "success")
  .map(([job, result]) => `${job} ${result ?? "never ran"}`);

let description = failed.length ? `Not passed: ${failed.join(", ")}.` : "Every release test passed.";
if (description.length > DESCRIPTION_LIMIT) description = `${description.slice(0, DESCRIPTION_LIMIT - 1)}…`;

print(failed.length ? "failure" : "success", description);
process.exit(failed.length ? 1 : 0);
