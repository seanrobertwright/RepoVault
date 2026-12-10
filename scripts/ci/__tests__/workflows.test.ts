// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const DIR = resolve(".github/workflows");

interface Job {
  needs?: string[];
  if?: string;
  steps?: Array<{ uses?: string }>;
}
interface Workflow {
  permissions?: Record<string, string>;
  concurrency?: { "cancel-in-progress"?: boolean };
  jobs: Record<string, Job>;
}

const read = (file: string) => parse(readFileSync(join(DIR, file), "utf8")) as Workflow;

describe("CI workflow", () => {
  const ci = read("ci.yml");

  it("makes ci-ok wait for every other job, so none can fail unnoticed", () => {
    const others = Object.keys(ci.jobs).filter((job) => job !== "ci-ok");
    expect([...(ci.jobs["ci-ok"].needs ?? [])].sort()).toEqual(others.sort());
  });

  it("runs ci-ok even when another job failed, because a skipped check counts as passed", () => {
    expect(ci.jobs["ci-ok"].if).toContain("always()");
  });

  it("cancels older runs", () => {
    expect(ci.concurrency?.["cancel-in-progress"]).toBe(true);
  });
});

describe.each(readdirSync(DIR))("workflow %s", (file) => {
  const workflow = read(file);

  it("pins every action to a full commit hash", () => {
    const actions = Object.values(workflow.jobs)
      .flatMap((job) => job.steps ?? [])
      .flatMap((step) => step.uses ?? []);
    for (const action of actions) {
      expect(action).toMatch(/^(\.\/|[^@]+@[0-9a-f]{40}$)/);
    }
  });

  it("declares its permissions", () => {
    expect(workflow.permissions).toBeDefined();
  });
});
