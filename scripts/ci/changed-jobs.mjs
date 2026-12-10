#!/usr/bin/env node
// Decides which heavy CI jobs a change needs. Reads NUL-separated paths on
// standard input and prints one `<job id>=true|false` line per heavy job, in the
// format of GITHUB_OUTPUT. ci-ok.mjs uses the same lines to tell a job that was
// rightly skipped from one that should have run.
//
// Anything not recognised as documentation runs every job.
//
// Usage: git diff --no-renames --name-only -z HEAD^1 HEAD | node scripts/ci/changed-jobs.mjs
import { readFileSync } from "node:fs";

// The build, the tests or the app can read text files in these folders.
const CODE_FOLDER = /^(\.github|crates|e2e|prisma|public|python-agent|scripts|src)\//;
const DOCUMENT = /\.(md|txt)$/i;
const DOCS_ASSET = /^docs\/.*\.(gif|jpe?g|pdf|png|svg|webp)$/i;

const isDocumentation = (file) =>
  !CODE_FOLDER.test(file) && (DOCUMENT.test(file) || DOCS_ASSET.test(file));

const files = readFileSync(0, "utf8").split("\0").filter(Boolean);
const docsOnly = files.length > 0 && files.every(isDocumentation);

for (const job of ["frontend", "contract", "docker", "rust"]) console.log(`${job}=${!docsOnly}`);
