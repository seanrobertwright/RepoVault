#!/usr/bin/env node
// Fails when an npm package's licence isn't on the allowlist in policy.json and no exception
// there covers it. It reads the lock file, so it also covers packages for other platforms
// and build tools. The build checks what ends up in the UI again (src/shell/about-repovault.ts).
//
// Usage: node scripts/licences/check-npm.mjs package-lock.json scripts/licences/policy.json
import { readFileSync } from "node:fs";
import { findException, isAllowed } from "./policy.mjs";

const [lockFile, policyFile] = process.argv.slice(2);
const { packages } = JSON.parse(readFileSync(lockFile, "utf8"));
if (!packages) throw new Error(`${lockFile} is not a package-lock.json.`);

/** @type {import("./policy.mjs").Policy} */
const { allowed, exceptions } = JSON.parse(readFileSync(policyFile, "utf8"));

const problems = new Set();
const used = new Set();
let count = 0;
for (const [path, { license, version }] of Object.entries(packages)) {
  // The first entry, without a path, is RepoVault itself.
  if (!path) continue;
  count++;
  const licence = license ?? null;
  if (licence !== null && isAllowed(licence, allowed)) continue;
  const name = path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length);
  const exception = findException(exceptions.npm, name, licence);
  if (exception) used.add(exception);
  else problems.add(`${name} ${version}: ${licence || "no licence named"}`);
}
for (const name of Object.keys(exceptions.npm)) {
  if (!used.has(name)) problems.add(`${name}: no package needs this exception as it is written`);
}

if (problems.size > 0) {
  console.error("Licences that scripts/licences/policy.json doesn't accept:");
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`All ${count} npm packages have an accepted licence (${used.size} exceptions).`);
