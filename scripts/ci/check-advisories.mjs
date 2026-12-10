#!/usr/bin/env node
// Fails when `npm audit` reports a high or critical advisory that is not in the
// known list. The known list is the debt this check started with: remove entries
// as dependencies are upgraded, and do not add one without saying why in the pull
// request.
//
// Usage: npm audit --json | node scripts/ci/check-advisories.mjs scripts/ci/known-advisories.json
import { readFileSync } from "node:fs";

const BLOCKING = new Set(["high", "critical"]);

const known = JSON.parse(readFileSync(process.argv[2], "utf8"));
const { vulnerabilities } = JSON.parse(readFileSync(0, "utf8"));
if (!vulnerabilities) throw new Error("npm audit did not return a report.");

const found = new Map();
for (const [name, { via }] of Object.entries(vulnerabilities)) {
  for (const advisory of via) {
    // A string names another vulnerable package, which has its own entry.
    if (typeof advisory === "string" || !BLOCKING.has(advisory.severity)) continue;
    const id = advisory.url.split("/").pop();
    found.set(id, `${id} (${advisory.severity}) ${name}: ${advisory.title}`);
  }
}

const fixed = Object.keys(known).filter((id) => !found.has(id));
if (fixed.length > 0) {
  console.log(`No longer reported, so remove from the known list: ${fixed.join(", ")}`);
}

const fresh = [...found].filter(([id]) => !Object.hasOwn(known, id));
if (fresh.length > 0) {
  console.error("New high or critical advisories:");
  for (const [, description] of fresh) console.error(`  ${description}`);
  process.exit(1);
}
console.log(`No new high or critical advisories (${found.size} known).`);
