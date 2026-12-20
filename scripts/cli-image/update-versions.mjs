#!/usr/bin/env node
// Pins the latest release of `claude`, `codex` and `gh` in Dockerfile.cli: the version of
// each, and the SHA-256 of its amd64 and arm64 downloads, as each maker publishes them.
// It rewrites only those ARG lines, and prints one line per program for the pull request.
// It changes nothing when any answer is missing or malformed.
//
// Usage: node scripts/cli-image/update-versions.mjs [Dockerfile.cli]
//
// GITHUB_TOKEN, when set, is sent to GitHub's API only, to raise its rate limit.
// CLI_VERSIONS_CLAUDE_URL and CLI_VERSIONS_GITHUB_API_URL replace the makers' addresses
// in tests.
import { readFileSync, writeFileSync } from "node:fs";

const CLAUDE_URL = url(
  "CLI_VERSIONS_CLAUDE_URL",
  "https://storage.googleapis.com/claude-code-dist-86c565f3-f756-42ad-8dfa-d59b1c096819/claude-code-releases",
);
const GITHUB_API_URL = url("CLI_VERSIONS_GITHUB_API_URL", "https://api.github.com");
const TOKEN = process.env.GITHUB_TOKEN?.trim() || undefined;

const VERSION = /^\d+\.\d+\.\d+$/;
const SHA256 = /^[0-9a-f]{64}$/;

/** An http or https address from the environment, or `fallback`, without a trailing `/`. */
function url(name, fallback) {
  const value = process.env[name]?.trim() || fallback;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    fail(`${name} isn't an address: ${value}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") fail(`${name} must be http or https: ${value}`);
  return value.replace(/\/+$/, "");
}

function fail(message) {
  console.error(`update-versions: ${message}`);
  process.exit(1);
}

/** Fetches `address`, refusing redirects, and gives up after 30 seconds. */
async function get(address, headers = {}) {
  const response = await fetch(address, { headers, redirect: "error", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${address} answered ${response.status}`);
  return response;
}

async function github(path) {
  const headers = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
  if (TOKEN) headers.authorization = `Bearer ${TOKEN}`;
  return (await get(`${GITHUB_API_URL}${path}`, headers)).json();
}

function check(program, what, value, pattern) {
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new Error(`${program}: the ${what} isn't valid: ${JSON.stringify(value)}`);
  }
  return value;
}

/** Claude Code's stable channel, and the checksums in that release's manifest. */
async function claude() {
  const version = check("claude", "version", (await (await get(`${CLAUDE_URL}/stable`)).text()).trim(), VERSION);
  const manifest = await (await get(`${CLAUDE_URL}/${version}/manifest.json`)).json();
  const checksum = (platform) =>
    check("claude", `checksum of ${platform}`, manifest?.platforms?.[platform]?.checksum, SHA256);
  return { version, amd64: checksum("linux-x64"), arm64: checksum("linux-arm64") };
}

/** The latest release on GitHub of `repo`, and the SHA-256 GitHub lists for two files. */
async function githubRelease(program, repo, tagPrefix, fileName) {
  const release = await github(`/repos/${repo}/releases/latest`);
  const tag = String(release?.tag_name ?? "");
  const version = check(program, "version", tag.startsWith(tagPrefix) ? tag.slice(tagPrefix.length) : tag, VERSION);
  const digest = (platform) => {
    const name = fileName(version, platform);
    const asset = (release.assets ?? []).find((candidate) => candidate?.name === name);
    return check(program, `checksum of ${name}`, String(asset?.digest ?? "").replace(/^sha256:/, ""), SHA256);
  };
  return { version, amd64: digest("amd64"), arm64: digest("arm64") };
}

const CODEX_TARGETS = { amd64: "x86_64-unknown-linux-musl", arm64: "aarch64-unknown-linux-musl" };

async function main() {
  const file = process.argv[2] ?? "Dockerfile.cli";
  const pins = {
    claude: await claude(),
    codex: await githubRelease("codex", "openai/codex", "rust-v", (_, platform) => `codex-${CODEX_TARGETS[platform]}.tar.gz`),
    gh: await githubRelease("gh", "cli/cli", "v", (version, platform) => `gh_${version}_linux_${platform}.tar.gz`),
  };

  let dockerfile = readFileSync(file, "utf8");
  const lines = [];
  for (const [program, { version, amd64, arm64 }] of Object.entries(pins)) {
    const prefix = program.toUpperCase();
    let before;
    for (const [name, value] of [
      [`${prefix}_VERSION`, version],
      [`${prefix}_SHA256_AMD64`, amd64],
      [`${prefix}_SHA256_ARM64`, arm64],
    ]) {
      const line = new RegExp(`^ARG ${name}=(\\S+)$`, "m");
      const found = line.exec(dockerfile);
      if (!found) throw new Error(`${file} has no line ARG ${name}=...`);
      if (name.endsWith("_VERSION")) before = found[1];
      dockerfile = dockerfile.replace(line, `ARG ${name}=${value}`);
    }
    lines.push(before === version ? `- ${program} ${version} (unchanged)` : `- ${program} ${before} → ${version}`);
  }
  writeFileSync(file, dockerfile);
  console.log(lines.join("\n"));
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
