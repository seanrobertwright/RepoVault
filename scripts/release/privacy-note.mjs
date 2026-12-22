#!/usr/bin/env node
// Fails unless the privacy note in the public releases repo, PRIVACY.md, is the one the app
// shows, src/components/about/privacy-note.md. Publish runs it before it releases anything,
// so people who haven't installed RepoVault read the same note as people who have.
//
// Line endings, a byte-order mark and the final newline don't count as differences.
//
// Usage: node scripts/release/privacy-note.mjs <app's note> <releases repo's copy>
import { readFileSync } from "node:fs";

const [app, published] = process.argv.slice(2);
if (!app || !published) {
  console.error("Usage: node scripts/release/privacy-note.mjs <app's note> <releases repo's copy>");
  process.exit(2);
}

/** @param {string} file */
const lines = (file) =>
  readFileSync(file, "utf8").replace(/^\uFEFF/, "").replaceAll("\r\n", "\n").trimEnd().split("\n");

const expected = lines(app);
const found = lines(published);
const length = Math.max(expected.length, found.length);
let first = 0;
while (first < length && expected[first] === found[first]) first += 1;

if (first < length) {
  console.error(
    `PRIVACY.md in the releases repo isn't the app's privacy note: it differs from line ${first + 1}. ` +
      "Copy src/components/about/privacy-note.md to PRIVACY.md in the releases repo, then run Publish again.",
  );
  process.exit(1);
}
console.log("PRIVACY.md in the releases repo is the app's privacy note.");
