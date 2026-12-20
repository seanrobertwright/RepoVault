// @vitest-environment node
// The fixtures were made with Tauri's CLI 2.13: `cargo tauri signer generate` made the two
// keys, of which only the public halves are kept, and `cargo tauri signer sign` signed
// installer.exe with the first.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/release/update-manifest.mjs");
const FIXTURES = resolve("scripts/release/__tests__/fixtures");
const fixture = (name: string) => readFileSync(join(FIXTURES, name), "utf8");
const URL = "https://github.com/example/repovault-releases/releases/download/v2.0.0/RepoVault_2.0.0_x64-setup.exe";

let work: string;
beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), "update-manifest-"));
  writeFileSync(join(work, "notes.md"), "## What's changed\n\n- Something (#1)\n");
  writeFileSync(join(work, "tampered.exe"), `${fixture("installer.exe")}!`);
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

function manifest({
  installer = join(FIXTURES, "installer.exe"),
  signature = join(FIXTURES, "installer.exe.sig"),
  key = fixture("release.pub"),
  version = "2.0.0",
  url = URL,
  notes = join(work, "notes.md"),
} = {}) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [SCRIPT, version, url, installer, signature, notes],
    { encoding: "utf8", env: { ...process.env, REPOVAULT_UPDATER_PUBLIC_KEY: key } },
  );
  return { status, stdout, stderr };
}

describe("the update manifest", () => {
  it("names the version, its notes, and the signed installer for 64-bit Windows", () => {
    const { status, stdout } = manifest();
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual({
      version: "2.0.0",
      notes: "## What's changed\n\n- Something (#1)",
      platforms: {
        "windows-x86_64": { signature: fixture("installer.exe.sig"), url: URL },
      },
    });
  });

  it("is refused when the installer was signed with another key", () => {
    const { status, stderr } = manifest({ key: fixture("other.pub") });
    expect(status).toBe(1);
    expect(stderr).toMatch(/signature/i);
  });

  it("is refused when the installer changed after signing", () => {
    const { status, stderr } = manifest({ installer: join(work, "tampered.exe") });
    expect(status).toBe(1);
    expect(stderr).toMatch(/signature/i);
  });

  it("is refused when the installer has no signature", () => {
    const { status, stderr } = manifest({ signature: join(work, "missing.sig") });
    expect(status).toBe(1);
    expect(stderr).toMatch(/signature/i);
  });

  it.each(["", "not base64 at all"])("is refused when the public key is unusable: %j", (key) => {
    expect(manifest({ key }).status).toBe(1);
  });

  it.each([
    ["the version isn't X.Y.Z", { version: "v2.0.0" }],
    ["the address isn't https", { url: URL.replace("https", "http") }],
    ["the address isn't one", { url: "RepoVault_2.0.0_x64-setup.exe" }],
  ])("is refused when %s", (_name, options) => {
    expect(manifest(options).status).toBe(1);
  });
});
