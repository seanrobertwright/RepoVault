#!/usr/bin/env node
// Finds the release that the release tests update from: the highest published version
// below the one being released. Reads the releases repo's published releases on standard
// input, as `gh release list --exclude-drafts --exclude-pre-releases --json tagName`
// prints them.
//
// Prints `version` in the format of GITHUB_OUTPUT. It is empty for the first release, which
// then tests the update between two builds of its own with different versions.
//
// Usage: gh release list ... | node scripts/release/previous-release.mjs <version>
import { readFileSync } from "node:fs";

// No leading zeros, as in semantic versioning.
const NUMBER = "(0|[1-9]\\d*)";
const VERSION = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}$`);

function fail(reason) {
  console.error(`No previous release: ${reason}`);
  process.exit(1);
}

/** The three numbers of `text`, or undefined when it isn't X.Y.Z. */
const parse = (text) => VERSION.exec(text)?.slice(1).map(Number);
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const [version] = process.argv.slice(2);
const current = parse(version ?? "");
if (!current) fail(`${JSON.stringify(version)} is not a version X.Y.Z.`);

let releases;
try {
  releases = JSON.parse(readFileSync(0, "utf8"));
} catch {
  fail("the list of releases can't be read.");
}
if (!Array.isArray(releases)) fail("the list of releases isn't a list.");

const earlier = releases
  .map((release) => /^v(.+)$/.exec(String(release?.tagName))?.[1])
  .filter((found) => found !== undefined && parse(found) && compare(parse(found), current) < 0)
  .sort((a, b) => compare(parse(b), parse(a)));

console.log(`version=${earlier[0] ?? ""}`);
