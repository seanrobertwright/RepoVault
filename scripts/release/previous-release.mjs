#!/usr/bin/env node
// Finds the release that the release tests update from: the highest published version
// below the one being released. Reads the tags of what was published on standard input,
// one per line, with or without a leading `v`:
//
// - for the installer, the releases repo's published releases that have an installer.
// - for Docker, the image's tags. Only `X.Y.Z` tags are published releases; candidate
//   and trial tags are ignored.
//
// Prints `version` in the format of GITHUB_OUTPUT. It is empty when nothing earlier was
// published, as for the first release.
//
// Usage: <list the tags> | node scripts/release/previous-release.mjs <version>
import { readFileSync } from "node:fs";

// No leading zeros, as in semantic versioning.
const NUMBER = "(0|[1-9]\\d*)";
const VERSION = new RegExp(`^v?${NUMBER}\\.${NUMBER}\\.${NUMBER}$`);

/** The version of `tag` and its three numbers, or undefined when it isn't [v]X.Y.Z. */
function parse(tag) {
  const numbers = VERSION.exec(tag)?.slice(1).map(Number);
  return numbers && { version: numbers.join("."), numbers };
}
const compare = (a, b) => a.numbers[0] - b.numbers[0] || a.numbers[1] - b.numbers[1] || a.numbers[2] - b.numbers[2];

const [version] = process.argv.slice(2);
const current = version?.startsWith("v") ? undefined : parse(version ?? "");
if (!current) {
  console.error(`No previous release: ${JSON.stringify(version)} is not a version X.Y.Z.`);
  process.exit(1);
}

const earlier = readFileSync(0, "utf8")
  .split("\n")
  .map((tag) => parse(tag.trim()))
  .filter((release) => release !== undefined && compare(release, current) < 0)
  .sort((a, b) => compare(b, a));

console.log(`version=${earlier[0]?.version ?? ""}`);
