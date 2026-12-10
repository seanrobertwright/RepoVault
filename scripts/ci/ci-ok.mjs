#!/usr/bin/env node
// The one required check. Reads the `needs` context of the ci-ok job as JSON on
// standard input and fails unless every job passed. A skipped job is accepted
// only when the `changes` job reported `<job id>=false` (see changed-jobs.mjs).
//
// Usage: node scripts/ci/ci-ok.mjs < needs.json
import { readFileSync } from "node:fs";

const needs = JSON.parse(readFileSync(0, "utf8"));
const jobs = Object.entries(needs ?? {});
if (jobs.length === 0) throw new Error("No jobs to check.");

const notNeeded = (job) => needs.changes?.outputs?.[job] === "false";

let failed = false;
for (const [job, { result }] of jobs) {
  const ok = result === "success" || (result === "skipped" && notNeeded(job));
  if (!ok) failed = true;
  console.log(`${ok ? "ok  " : "FAIL"} ${job}: ${result}`);
}
process.exit(failed ? 1 : 0);
