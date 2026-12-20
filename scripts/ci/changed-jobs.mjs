#!/usr/bin/env node
// Decides which heavy CI jobs a change needs. Reads NUL-separated paths on
// standard input and prints one `<job id>=true|false` line per heavy job, in the
// format of GITHUB_OUTPUT. ci-ok.mjs uses the same lines to tell a job that was
// rightly skipped from one that should have run.
//
// Anything not recognised as documentation runs every job, except that the Windows job
// runs only for the files in WINDOWS_INPUT. The installer also brings the UI, but npm packages
// and most files of the UI aren't in it: that job is slow, and every push to master runs it.
//
// Usage: git diff --no-renames --name-only -z HEAD^1 HEAD | node scripts/ci/changed-jobs.mjs
import { readFileSync } from "node:fs";

// The build, the tests or the app can read text files in these folders.
const CODE_FOLDER = /^(\.github|crates|e2e|public|scripts|src)\//;
const DOCUMENT = /\.(md|txt)$/i;
const DOCS_ASSET = /^docs\/.*\.(gif|jpe?g|pdf|png|svg|webp)$/i;

// What the Rust build and its tests read, and what is only for the installer and its check.
const WINDOWS_INPUT =
  /^(crates\/|scripts\/installer\/|scripts\/release\/release-data\.mjs$|LICENSE$|Cargo\.(toml|lock)$|rust-toolchain\.toml$|\.github\/workflows\/ci\.yml$|src\/shell\/security-headers\.json$|src\/generated\/api-types\.ts$)/;

const isDocumentation = (file) =>
  !CODE_FOLDER.test(file) && (DOCUMENT.test(file) || DOCS_ASSET.test(file));

const files = readFileSync(0, "utf8").split("\0").filter(Boolean);
const docsOnly = files.length > 0 && files.every(isDocumentation);

for (const job of ["frontend", "contract", "docker", "rust"]) console.log(`${job}=${!docsOnly}`);
console.log(`windows=${files.length === 0 || files.some((file) => WINDOWS_INPUT.test(file))}`);
