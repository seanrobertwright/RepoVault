// @vitest-environment node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/release/previous-release.mjs");

/** The tags of the published releases or images, one per line. */
const tags = (...names: string[]) => names.map((name) => `${name}\n`).join("");

function previous(version: string, list: string) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, version], { input: list, encoding: "utf8" });
  return { code: status, stdout, stderr };
}

describe("the previous release", () => {
  it("is the highest published version below the one being released", () => {
    const { code, stdout } = previous("2.1.0", tags("v2.0.0", "v2.0.10", "v2.0.9", "v1.9.0"));
    expect(code).toBe(0);
    expect(stdout).toBe("version=2.0.10\n");
  });

  it("reads the image's tags, which have no v", () => {
    expect(previous("2.1.0", tags("2.0.0", "2.0.1", "1.9.0")).stdout).toBe("version=2.0.1\n");
  });

  it("ignores this version and later ones, which a release run again or a hotfix can meet", () => {
    expect(previous("2.0.1", tags("v2.1.0", "v2.0.1", "v2.0.0")).stdout).toBe("version=2.0.0\n");
  });

  it("ignores tags that aren't releases, such as candidate and trial images", () => {
    const list = tags("v1.9.0-trial.1", "latest", "1.9.0-candidate", "2.0.0-trial.1-candidate", "v1.8.0", "\r", "");
    expect(previous("2.0.0", list).stdout).toBe("version=1.8.0\n");
  });

  it("reads Windows line ends", () => {
    expect(previous("2.0.0", "v1.7.0\r\nv1.8.0\r\n").stdout).toBe("version=1.8.0\n");
  });

  it("is empty for the first release, which then tests two builds of its own", () => {
    const { code, stdout } = previous("2.0.0", "");
    expect(code).toBe(0);
    expect(stdout).toBe("version=\n");
  });

  it("fails for a version that isn't X.Y.Z", () => {
    const { code, stderr } = previous("2.0", tags());
    expect(code).toBe(1);
    expect(stderr).not.toBe("");
  });
});
