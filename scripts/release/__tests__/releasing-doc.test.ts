// @vitest-environment node
// docs/releasing.md: what the owner follows when releasing, and when a release goes wrong.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const doc = readFileSync("docs/releasing.md", "utf8").replaceAll("\r\n", "\n");

/** The text of the section under `heading`, up to the next heading of the same level or higher. */
function section(heading: string) {
  const start = doc.indexOf(`\n## ${heading}\n`);
  expect(start, `docs/releasing.md has no section "${heading}"`).toBeGreaterThan(-1);
  const rest = doc.slice(start + heading.length + 5);
  const end = rest.search(/\n## /);
  return end === -1 ? rest : rest.slice(0, end);
}

describe("the release guide", () => {
  it("says how to stop a bad release: point the manifest back, then publish a fix with a higher version", () => {
    const text = section("Stopping a bad release");
    expect(text).toMatch(/gh release edit "\$GOOD"[^\n]*--latest/);
    expect(text).toMatch(/gh release edit "\$BAD"[^\n]*--prerelease/);
    expect(text).toMatch(/higher version/);
  });

  it("says how to restore a backup, on the desktop and in Docker", () => {
    const text = section("Restoring a backup");
    expect(text).toContain("-before-upgrade.db");
    expect(text).toContain("%LOCALAPPDATA%\\com.repovault.desktop");
    expect(text).toContain("repovault_db_data");
    expect(text).toContain("dev.db-wal");
  });

  it("says how to replace a leaked updater key, with one release signed by the old key", () => {
    const text = section("Replacing a leaked updater key");
    expect(text).toContain("cargo tauri signer generate");
    expect(text).toContain("UPDATER_TRUSTED_KEY");
    expect(text).toContain("TAURI_SIGNING_PRIVATE_KEY");
  });

  it("names the checklist that Publish asks about, item by item", () => {
    const text = section("Publishing");
    for (const item of [
      "signed-in-with-github",
      "chatted-with-each-ai-provider",
      "updated-and-restarted",
      "saw-a-notification",
      "checked-the-installer",
    ]) {
      expect(text).toContain(item);
    }
  });

  it("says what the release tests check, and that Publish needs this tag's status", () => {
    const text = section("Release tests");
    for (const words of ["previous release", "master key", "migration", "uninstall", "/healthz", "Playwright", "contract suite", "0.0.1"]) {
      expect(text).toContain(words);
    }
    expect(text).toContain("release-tests/vX.Y.Z");
    expect(section("Publishing")).toContain("release-tests/vX.Y.Z");
    expect(doc).not.toMatch(/Until they exist/);
  });

  it("says how to make a trial release", () => {
    expect(section("Trial releases")).toMatch(/v\d+\.\d+\.\d+-trial\.1/);
  });
});
