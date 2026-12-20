// @vitest-environment node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { RELEASE_TEST_JOBS as JOBS } from "../release-tests-status.mjs";

const SCRIPT = resolve("scripts/release/release-tests.mjs");
const RUN = "https://github.com/owner/repo/actions/runs/1";

type Result = "success" | "failure" | "cancelled" | "skipped";

/** A `needs` context like the one GitHub Actions gives the job that records the result. */
const needs = (results: Partial<Record<string, Result>> = {}) =>
  Object.fromEntries(
    JOBS.filter((job) => results[job] !== undefined || !(job in results)).map((job) => [
      job,
      { result: results[job] ?? "success", outputs: {} },
    ]),
  );

function record(tag: string, context: unknown, ...flags: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, tag, RUN, ...flags], {
    input: typeof context === "string" ? context : JSON.stringify(context),
    encoding: "utf8",
  });
  return { code: status, status: stdout ? JSON.parse(stdout) : undefined, stderr };
}

describe("the release tests' status", () => {
  it("is success for the tag when every release test passed", () => {
    const { code, status } = record("v2.0.0", needs());
    expect(code).toBe(0);
    expect(status).toEqual({
      state: "success",
      context: "release-tests/v2.0.0",
      description: expect.any(String),
      target_url: RUN,
    });
  });

  describe.each(JOBS)("when %s", (job) => {
    it.each<[string, Partial<Record<string, Result>>]>([
      ["failed", { [job]: "failure" }],
      ["was cancelled", { [job]: "cancelled" }],
      ["was skipped", { [job]: "skipped" }],
      ["never ran", { [job]: undefined }],
    ])("%s, is failure and names it", (_name, results) => {
      const { code, status } = record("v2.0.0", needs(results));
      expect(code).toBe(1);
      expect(status.state).toBe("failure");
      expect(status.context).toBe("release-tests/v2.0.0");
      expect(status.description).toContain(job);
      expect(status.description.length).toBeLessThanOrEqual(140);
    });
  });

  it("is pending with --pending, whatever the results say, so an older result never stands", () => {
    const { code, status } = record("v2.0.0", needs(), "--pending");
    expect(code).toBe(0);
    expect(status).toEqual({
      state: "pending",
      context: "release-tests/v2.0.0",
      description: expect.any(String),
      target_url: RUN,
    });
  });

  it.each([
    ["the results are unreadable", "not json"],
    ["there are no results", {}],
  ])("is failure when %s", (_name, context) => {
    const { code, status } = record("v2.0.0", context);
    expect(code).toBe(1);
    expect(status.state).toBe("failure");
  });
});

// The status this records is what Publish reads. One deliberately failed release test must
// stop Publish, and only all of them passing may let it go ahead.
describe("Publish, given the status the release tests recorded", () => {
  const CHECKLIST = JSON.stringify({
    "signed-in-with-github": true,
    "chatted-with-each-ai-provider": true,
    "updated-and-restarted": true,
    "saw-a-notification": true,
    "checked-the-installer": true,
  });

  function publish(tag: string, recorded: unknown) {
    return spawnSync(process.execPath, [resolve("scripts/release/publish-check.mjs"), `refs/tags/${tag}`], {
      input: JSON.stringify({ statuses: [recorded] }),
      encoding: "utf8",
      env: { ...process.env, INPUTS: CHECKLIST },
    });
  }

  it("goes ahead when every release test passed", () => {
    expect(publish("v2.0.0", record("v2.0.0", needs()).status).status).toBe(0);
  });

  it.each(JOBS)("refuses when %s is made to fail on purpose", (job) => {
    const published = publish("v2.0.0", record("v2.0.0", needs({ [job]: "failure" })).status);
    expect(published.status).toBe(1);
    expect(published.stderr).toContain("release-tests/v2.0.0");
  });

  it("refuses a release whose only passed release tests are a trial's", () => {
    expect(publish("v2.0.0", record("v2.0.0-trial.1", needs()).status).status).toBe(1);
  });
});
