#!/usr/bin/env node
// Records the result of a tag's release tests as a commit status, which Publish reads
// (publish-check.mjs). Reads the `needs` context of the job that records it as JSON on
// standard input, and prints the status, as `gh api repos/{repo}/statuses/{sha}` takes it.
//
// The status is `success` only when every release test passed. One that failed, was
// cancelled, was skipped or isn't in `needs` at all makes it `failure`, and then this
// script ends with code 1 after printing it.
//
// Its context is `release-tests/<tag>`, so a trial of the same commit never stands in for
// the release.
//
// Usage: node scripts/release/release-tests.mjs <tag> <run url> < needs.json
import { readFileSync } from "node:fs";

/** The release tests, as release.yml names their jobs. */
const JOBS = ["installer-tests", "docker-tests", "browser-tests", "contract-tests"];
/** GitHub's limit for a status's description. */
const DESCRIPTION_LIMIT = 140;

const [tag, url] = process.argv.slice(2);

let needs = {};
try {
  const read = JSON.parse(readFileSync(0, "utf8"));
  if (read && typeof read === "object" && !Array.isArray(read)) needs = read;
} catch {
  // Every job then counts as never run.
}

const failed = JOBS.filter((job) => {
  const result = Object.hasOwn(needs, job) ? needs[job]?.result : undefined;
  return result !== "success";
}).map((job) => {
  const result = Object.hasOwn(needs, job) ? needs[job]?.result : undefined;
  return `${job} ${result ?? "never ran"}`;
});

let description = failed.length ? `Not passed: ${failed.join(", ")}.` : "Every release test passed.";
if (description.length > DESCRIPTION_LIMIT) description = `${description.slice(0, DESCRIPTION_LIMIT - 1)}…`;

console.log(
  JSON.stringify({
    state: failed.length ? "failure" : "success",
    context: `release-tests/${tag}`,
    description,
    target_url: url,
  }),
);
process.exit(failed.length ? 1 : 0);
