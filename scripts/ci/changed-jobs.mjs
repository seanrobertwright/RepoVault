#!/usr/bin/env node
// Decides which heavy CI jobs a change needs. Reads NUL-separated paths on
// standard input and prints one `<job id>=true|false` line per heavy job, in the
// format of GITHUB_OUTPUT. ci-ok.mjs uses the same lines to tell a job that was
// rightly skipped from one that should have run.
//
// Anything not recognised as documentation runs every job, except that the Windows job
// runs only for the files in WINDOWS_INPUT. The installer also brings the UI, but npm packages
// and most files of the UI aren't in it. The Windows job is slow and bills at twice the rate
// of Linux, so it never runs when the EVENT variable is pull_request: a push to master runs
// it instead. An empty list of files runs every job.
//
// Usage: git diff --no-renames --name-only -z HEAD^1 HEAD | EVENT=pull_request node scripts/ci/changed-jobs.mjs
import { readFileSync } from "node:fs";

// The build, the tests or the app can read text files in these folders.
const CODE_FOLDER = /^(\.github|crates|e2e|prisma|public|python-agent|scripts|src)\//;
const DOCUMENT = /\.(md|txt)$/i;
const DOCS_ASSET = /^docs\/.*\.(gif|jpe?g|pdf|png|svg|webp)$/i;

// What the Rust build and its tests read, and what is only for the installer.
const WINDOWS_INPUT =
  /^(crates\/|scripts\/installer\/|LICENSE$|prisma\/migrations\/|Cargo\.(toml|lock)$|rust-toolchain\.toml$|\.github\/workflows\/ci\.yml$|src\/shell\/security-headers\.json$|src\/generated\/api-types\.ts$)/;

const isDocumentation = (file) =>
  !CODE_FOLDER.test(file) && (DOCUMENT.test(file) || DOCS_ASSET.test(file));

const files = readFileSync(0, "utf8").split("\0").filter(Boolean);
const docsOnly = files.length > 0 && files.every(isDocumentation);

for (const job of ["frontend", "contract", "docker", "rust"]) console.log(`${job}=${!docsOnly}`);
const pullRequest = process.env.EVENT === "pull_request";
const windows =
  !pullRequest && (files.length === 0 || files.some((file) => WINDOWS_INPUT.test(file)));
console.log(`windows=${windows}`);
