// @vitest-environment node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/release/previous-release.mjs");

/** What `gh release list --exclude-drafts --exclude-pre-releases --json tagName` prints. */
const releases = (...tags: string[]) => tags.map((tagName) => ({ tagName }));

function previous(version: string, list: unknown) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, version], {
    input: typeof list === "string" ? list : JSON.stringify(list),
    encoding: "utf8",
  });
  return { code: status, stdout, stderr };
}

describe("the previous release", () => {
  it("is the highest published version below the one being released", () => {
    const { code, stdout } = previous("2.1.0", releases("v2.0.0", "v2.0.10", "v2.0.9", "v1.9.0"));
    expect(code).toBe(0);
    expect(stdout).toBe("version=2.0.10\n");
  });

  it("ignores this version and later ones, which a release run again or a hotfix can meet", () => {
    expect(previous("2.0.1", releases("v2.1.0", "v2.0.1", "v2.0.0")).stdout).toBe("version=2.0.0\n");
  });

  it("ignores tags that aren't releases", () => {
    expect(previous("2.0.0", releases("v1.9.0-trial.1", "latest", "1.8.0", "v1.8.0")).stdout).toBe("version=1.8.0\n");
  });

  it("is empty for the first release, which then tests two builds of its own", () => {
    const { code, stdout } = previous("2.0.0", releases());
    expect(code).toBe(0);
    expect(stdout).toBe("version=\n");
  });

  it.each([
    ["the list is unreadable", "not json"],
    ["the list isn't a list", { tagName: "v1.0.0" }],
  ])("fails when %s, rather than skip the update test", (_name, list) => {
    const { code, stderr } = previous("2.0.0", list);
    expect(code).toBe(1);
    expect(stderr).not.toBe("");
  });

  it("fails for a version that isn't X.Y.Z", () => {
    expect(previous("2.0", releases()).code).toBe(1);
  });
});
