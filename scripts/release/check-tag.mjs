#!/usr/bin/env node
// Decides whether a tag may start a release. Run it from the root of a checkout that has
// the master branch.
//
// - A release tag is `vX.Y.Z`. A trial tag is `vX.Y.Z-trial.N`, which builds everything a
//   release does and stops at the draft; Publish refuses it.
// - X.Y.Z must be the version of the Cargo workspace at the tagged commit.
// - The tagged commit must be on master.
// - The newest `ci-ok` check of the commit must have passed. Reads the commit's check runs
//   on standard input, as `gh api repos/{repo}/commits/{sha}/check-runs?check_name=ci-ok`
//   prints them.
//
// Prints `version`, `trial` and `image-tag` in the format of GITHUB_OUTPUT, or fails and
// says why.
//
// Usage: gh api ... | node scripts/release/check-tag.mjs <tag> <commit> [--master <ref>]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [tag, commit, ...rest] = process.argv.slice(2);
const masterAt = rest.indexOf("--master");
const master = masterAt === -1 ? "origin/master" : rest[masterAt + 1];

function refuse(reason) {
  console.error(`No release: ${reason}`);
  process.exit(1);
}

if (!tag || !commit || !master) {
  refuse("usage: check-tag.mjs <tag> <commit> [--master <ref>]");
}

// No leading zeros, as in semantic versioning.
const NUMBER = "(?:0|[1-9]\\d*)";
const parts = new RegExp(`^v(${NUMBER}\\.${NUMBER}\\.${NUMBER})(?:-trial\\.(${NUMBER}))?$`).exec(tag);
if (!parts) refuse(`${JSON.stringify(tag)} is not a version tag. Use vX.Y.Z, or vX.Y.Z-trial.N for a trial.`);
const [, version, trialNumber] = parts;
const trial = trialNumber !== undefined;

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

let cargo;
try {
  cargo = git("show", `${commit}:Cargo.toml`).replaceAll("\r\n", "\n");
} catch {
  refuse(`the commit ${commit} or its Cargo.toml can't be read.`);
}
const cargoVersion = /^\[workspace\.package\]\n(?:(?!\[).*\n)*?version = "([^"]+)"/m.exec(cargo)?.[1];
if (!cargoVersion) refuse("the Cargo workspace at the tagged commit has no version.");
if (cargoVersion !== version) {
  refuse(`the tag ${tag} names ${version}, but the Cargo workspace is at ${cargoVersion}.`);
}

try {
  git("merge-base", "--is-ancestor", commit, master);
} catch {
  refuse(`the commit ${commit} is not on ${master}. Tag a commit on master.`);
}

/** The newest `ci-ok` check run, or undefined. */
function newestCiOk() {
  let checks;
  try {
    checks = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    refuse("the list of ci-ok checks can't be read.");
  }
  const runs = Array.isArray(checks?.check_runs) ? checks.check_runs : [];
  // GitHub writes every time in the same UTC format, so the text sorts by time.
  return runs
    .filter((run) => run?.name === "ci-ok")
    .sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0];
}

const ciOk = newestCiOk();
if (!ciOk) refuse(`ci-ok never ran on ${commit}.`);
if (ciOk.status !== "completed" || ciOk.conclusion !== "success") {
  refuse(`the newest ci-ok of ${commit} is ${ciOk.status}, ${ciOk.conclusion ?? "with no result"}.`);
}

const imageTag = trial ? `${version}-trial.${trialNumber}-candidate` : `${version}-candidate`;
console.log(`version=${version}\ntrial=${trial}\nimage-tag=${imageTag}`);
