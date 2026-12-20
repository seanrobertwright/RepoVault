// @vitest-environment node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/release/publish-check.mjs");

/** The owner's checks before a release, as the Publish workflow's inputs. */
const CHECKLIST = {
  "signed-in-with-github": true,
  "chatted-with-each-ai-provider": true,
  "updated-and-restarted": true,
  "saw-a-notification": true,
  "checked-the-installer": true,
};

/** What `gh api repos/{repo}/commits/{ref}/status` prints, newest status per context. */
const status = (...statuses: Array<{ context: string; state: string }>) => ({ statuses });
const passed = { context: "release-tests/v2.0.0", state: "success" };

function check(ref: string, inputs: unknown = CHECKLIST, statuses: unknown = status(passed)) {
  const { status: code, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, ref], {
    input: JSON.stringify(statuses),
    encoding: "utf8",
    env: { ...process.env, INPUTS: JSON.stringify(inputs) },
  });
  return { code, stdout, stderr };
}

describe("Publish", () => {
  it("goes ahead for a version tag, with the checklist confirmed and the release tests passed", () => {
    const { code, stdout } = check("refs/tags/v2.0.0");
    expect(code).toBe(0);
    expect(stdout).toBe("version=2.0.0\n");
  });

  it.each(Object.keys(CHECKLIST))("refuses until the owner confirms %s", (item) => {
    const { code, stderr } = check("refs/tags/v2.0.0", { ...CHECKLIST, [item]: false });
    expect(code).toBe(1);
    expect(stderr).toContain(item);
  });

  it("refuses when the checklist is missing", () => {
    expect(check("refs/tags/v2.0.0", {}).code).toBe(1);
  });

  it.each([
    ["the release tests never ran", status()],
    ["the release tests failed", status({ ...passed, state: "failure" })],
    ["the release tests are still running", status({ ...passed, state: "pending" })],
    ["the release tests ended in an error", status({ ...passed, state: "error" })],
    ["only another status passed", status({ context: "ci-ok", state: "success" })],
    ["only a trial of this version passed", status({ ...passed, context: "release-tests/v2.0.0-trial.1" })],
    ["only another version passed", status({ ...passed, context: "release-tests/v1.9.0" })],
    ["only a status without the tag passed", status({ ...passed, context: "release-tests" })],
    ["the statuses are unreadable", null],
  ])("refuses when %s", (_name, statuses) => {
    const { code, stderr } = check("refs/tags/v2.0.0", CHECKLIST, statuses);
    expect(code).toBe(1);
    expect(stderr).toContain("release-tests");
  });

  it.each(["refs/heads/master", "refs/tags/v2.0.0-trial.1", "refs/tags/v2.0", "v2.0.0"])(
    "refuses anything but a release tag: %s",
    (ref) => {
      const { code, stderr } = check(ref);
      expect(code).toBe(1);
      expect(stderr).toMatch(/vX\.Y\.Z/);
    },
  );
});
