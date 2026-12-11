#!/usr/bin/env node
// Writes src/generated/rust-notices.json: the licences of the crates in the Rust programs.
// The build of the UI adds them to its notices (src/shell/about-repovault.ts), and doesn't
// need Rust for that. Fails when a crate's licence isn't on the allowlist in policy.json
// and no exception there covers it.
//
// With --check it writes nothing, and fails when the file is out of date.
//
// It needs cargo-about, in the version that CI installs (.github/workflows/ci.yml).
// Usage: node scripts/licences/rust-notices.mjs [--check]
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { licenceText } from "./files.mjs";
import { hasReason } from "./policy.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const FILE = join(ROOT, "src/generated/rust-notices.json");

/** Where the programs run. Crates only needed elsewhere are left out. */
const TARGETS = ["x86_64-pc-windows-msvc", "x86_64-unknown-linux-gnu", "aarch64-unknown-linux-gnu"];

/** cargo-about's settings, made from the allowlist that the npm packages share. */
function settings() {
  /** @type {import("./policy.mjs").Policy} */
  const { allowed, exceptions } = JSON.parse(
    readFileSync(join(import.meta.dirname, "policy.json"), "utf8"),
  );
  const crates = Object.entries(exceptions.rust).map(([name, exception]) => {
    if (!hasReason(exception)) throw new Error(`The exception for the crate ${name} needs a reason.`);
    return `[${JSON.stringify(name)}]\naccepted = [${JSON.stringify(exception.licence)}]`;
  });
  // A JSON list of strings is a TOML list too.
  return [
    `accepted = ${JSON.stringify(allowed)}`,
    `targets = ${JSON.stringify(TARGETS)}`,
    "ignore-dev-dependencies = true",
    "ignore-build-dependencies = true",
    "private = { ignore = true }",
    ...crates,
  ].join("\n");
}

function cargoAbout() {
  const folder = mkdtempSync(join(tmpdir(), "rust-notices-"));
  try {
    const config = join(folder, "about.toml");
    const output = join(folder, "about.json");
    writeFileSync(config, settings());
    const run = (/** @type {string[]} */ ...args) =>
      execFileSync("cargo", args, { cwd: ROOT, stdio: "inherit" });
    run("fetch", "--locked");
    // --frozen also keeps it offline, so the result depends only on the crates.
    run("about", "generate", "--workspace", "--frozen", "--fail", "--format", "json", "-c", config, "-o", output);
    return JSON.parse(readFileSync(output, "utf8"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * One entry per crate, licence and text. A crate can have several texts for one licence.
 * All of it decides the order, so that --check doesn't depend on cargo-about's order.
 */
const notices = cargoAbout()
  .licenses.flatMap(({ id, text, source_path: source, used_by: usedBy }) =>
    usedBy.map(({ crate }) => ({
      name: crate.name,
      version: crate.version,
      licence: id,
      // Without a source, the text is a template with gaps for the year and the holder.
      text: source
        ? text.replaceAll("\r\n", "\n").trim()
        : licenceText(crate.name, dirname(crate.manifest_path), new RegExp(id.split("-")[0], "i")),
    })),
  )
  .map((notice) => [`${notice.name}\0${notice.version}\0${notice.licence}\0${notice.text}`, notice])
  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  .map(([, notice]) => notice);

// Many crates share a text, so each text is stored once.
const texts = [...new Set(notices.map(({ text }) => text))];
const json = `${JSON.stringify(
  { crates: notices.map(({ text, ...crate }) => ({ ...crate, text: texts.indexOf(text) })), texts },
  null,
  1,
)}\n`;

if (!process.argv.includes("--check")) {
  writeFileSync(FILE, json);
} else if (readFileSync(FILE, "utf8") !== json) {
  console.error("src/generated/rust-notices.json is out of date. Run `npm run generate:notices`.");
  process.exit(1);
}
console.log(`${notices.length} notices for Rust crates, with ${texts.length} different texts.`);
