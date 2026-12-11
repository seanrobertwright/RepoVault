#!/usr/bin/env node
// Checks the installer that `npm run build:installer` made. Makes a second one with a lower
// version from the same build, and gives both to check.ps1.
//
// Usage: npm run test:installer
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../..");
const CONFIG = "crates/desktop/tauri.installer.conf.json";
const OLDER = "0.0.1";

const run = (/** @type {string} */ program, /** @type {string[]} */ ...args) =>
  execFileSync(program, args, { cwd: ROOT, stdio: "inherit" });

/** The version of the desktop app, which is the one of the Cargo workspace. */
function version() {
  const metadata = execFileSync(
    "cargo",
    ["metadata", "--no-deps", "--locked", "--format-version", "1"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  /** @type {{ packages: { name: string, version: string }[] }} */
  const { packages } = JSON.parse(metadata);
  const app = packages.find(({ name }) => name === "repovault-desktop");
  if (!app) throw new Error("The Cargo workspace has no repovault-desktop.");
  return app.version;
}

const installer = (/** @type {string} */ number) =>
  join(ROOT, `target/release/bundle/nsis/RepoVault_${number}_x64-setup.exe`);

run("cargo", "tauri", "bundle", "--ci", "--config", CONFIG, "--config", JSON.stringify({ version: OLDER }));
run(
  "powershell",
  ...["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(import.meta.dirname, "check.ps1")],
  ...["-Installer", installer(version()), "-OlderInstaller", installer(OLDER)],
);
