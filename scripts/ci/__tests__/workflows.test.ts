// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const DIR = resolve(".github/workflows");

interface Job {
  needs?: string[];
  if?: string;
  permissions?: Record<string, string>;
  outputs?: Record<string, string>;
  "runs-on"?: string;
  steps?: Array<{ uses?: string; run?: string; with?: Record<string, unknown> }>;
}
interface Workflow {
  on?: { schedule?: Array<{ cron: string }> };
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

  it("runs the contract suite and checks that every handler has its cases", () => {
    const steps = ci.jobs.contract?.steps ?? [];
    expect(steps.map((step) => step.run)).toEqual(
      expect.arrayContaining(["npm run contract", "npm run contract:coverage"]),
    );
  });

  it("formats, lints and tests the Rust code", () => {
    expect(ci.jobs.rust?.steps?.map((step) => step.run)).toEqual(
      expect.arrayContaining([
        "cargo fmt --all --check",
        "cargo clippy --workspace --exclude repovault-desktop --all-targets --locked -- -D warnings",
        "cargo test --workspace --exclude repovault-desktop --locked",
      ]),
    );
  });

  it("builds the desktop app and runs all the Rust tests on Windows, when the change needs it", () => {
    const { windows, changes } = ci.jobs;
    // GitHub's Windows image, unless WINDOWS_RUNNER names a self-hosted runner.
    expect(windows?.["runs-on"]).toBe("${{ vars.WINDOWS_RUNNER || 'windows-2025' }}");
    expect(windows?.if).toBe("needs.changes.outputs.windows == 'true'");
    expect(changes.outputs?.windows).toBe("${{ steps.jobs.outputs.windows }}");
    expect(windows?.steps?.map((step) => step.run)).toEqual(
      expect.arrayContaining([
        "cargo clippy --workspace --all-targets --locked -- -D warnings",
        "cargo test --workspace --locked",
        "cargo build --package repovault-desktop --locked",
      ]),
    );
  });

  it("installs, updates and uninstalls the desktop app on Windows", () => {
    expect(ci.jobs.windows?.steps?.map((step) => step.run)).toContain("npm run test:installer");
  });

  it("checks the licences of npm packages on every pull request, and of crates when code changes", () => {
    const commands = (job: string) => ci.jobs[job]?.steps?.map((step) => step.run);
    expect(ci.jobs.hygiene.if).toBeUndefined();
    expect(commands("hygiene")).toContain("npm run check:licences");
    expect(commands("rust")).toContain("npm run generate:notices -- --check");
  });

  it("cancels older runs", () => {
    expect(ci.concurrency?.["cancel-in-progress"]).toBe(true);
  });
});

describe("nightly workflow", () => {
  const nightly = read("nightly.yml");
  const commands = (job: string) => (nightly.jobs[job]?.steps ?? []).map((step) => step.run ?? "");

  it("runs once a day, and tests only when master has changed", () => {
    expect(nightly.on?.schedule?.map(({ cron }) => cron)).toEqual([
      expect.stringMatching(/^\d+ \d+ \* \* \*$/),
    ]);
    expect(commands("due").join("\n")).toContain("scripts/ci/nightly-due.mjs");
    expect(nightly.jobs.browser?.needs).toEqual(["due"]);
    expect(nightly.jobs.browser?.if).toContain("needs.due.outputs.due == 'true'");
  });

  it("runs both Playwright suites", () => {
    expect(commands("browser")).toEqual(
      expect.arrayContaining(["npm run test:e2e", "npm run test:e2e:shell"]),
    );
  });

  it("finds its open issue after a maintainer has changed the labels", () => {
    const search = /gh issue list[^|]*/.exec(commands("report").join("\n"))?.[0];
    expect(search).toContain("--state open");
    expect(search).not.toContain("--label");
  });

  it("opens an issue when any other job fails, with no more access than that needs", () => {
    const { report, ...others } = nightly.jobs;
    expect([...(report?.needs ?? [])].sort()).toEqual(Object.keys(others).sort());
    expect(report?.if).toContain("failure()");
    expect(commands("report").join("\n")).toContain("gh issue create");
    expect(report?.permissions).toEqual({ issues: "write" });
    for (const { permissions } of Object.values(others)) {
      expect(Object.values(permissions ?? {})).not.toContain("write");
    }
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

describe("Dependabot", () => {
  interface Update {
    "package-ecosystem": string;
    directory?: string;
    directories?: string[];
    schedule: { interval: string };
    groups?: Record<string, { "applies-to"?: string; "update-types"?: string[] }>;
    "open-pull-requests-limit"?: number;
  }
  const readDependabot = () => parse(readFileSync(resolve(".github/dependabot.yml"), "utf8")) as { updates: Update[] };

  it("covers crates, npm, Docker base images and Actions", () => {
    const ecosystems = readDependabot().updates.map((update) => update["package-ecosystem"]);
    expect(ecosystems.sort()).toEqual(["cargo", "docker", "github-actions", "npm"]);
  });

  it("groups minor and patch updates monthly, and leaves security fixes out of the groups", () => {
    for (const update of readDependabot().updates) {
      const name = update["package-ecosystem"];
      expect(update.schedule.interval, name).toBe("monthly");
      const groups = Object.values(update.groups ?? {});
      expect(groups, name).toContainEqual({ "applies-to": "version-updates", "update-types": ["minor", "patch"] });
      // A group that applied to security updates would hold a fix back until the others
      // in it were ready. Security updates open as soon as an advisory is published.
      for (const group of groups) expect(group["applies-to"], name).not.toBe("security-updates");
      // A limit of 0 stops version updates, and with them nothing would be grouped.
      expect(update["open-pull-requests-limit"], name).not.toBe(0);
    }
  });
});

describe("CLI versions workflow", () => {
  const workflow = () => read("cli-versions.yml") as Workflow & { on: { workflow_dispatch?: unknown } };
  const script = () => (workflow().jobs.update?.steps ?? []).map((step) => step.run ?? "").join("\n");

  it("runs once a month, and by hand", () => {
    expect(workflow().on.schedule?.map(({ cron }) => cron)).toEqual([expect.stringMatching(/^\d+ \d+ \d+ \* \*$/)]);
    expect(workflow().on).toHaveProperty("workflow_dispatch");
  });

  it("updates the versions and checksums in Dockerfile.cli and opens a pull request", () => {
    expect(script()).toContain("node scripts/cli-image/update-versions.mjs Dockerfile.cli");
    expect(script()).toContain("gh pr create");
  });

  it("starts CI on that pull request, which builds the image and starts each program", () => {
    // A pull request opened with GITHUB_TOKEN starts no workflow, but a dispatch does,
    // and ci-ok then reports on the pull request's commit.
    expect(script()).toMatch(/gh workflow run ci\.yml --ref "?\$branch"?/);
    expect(read("ci.yml").on).toHaveProperty("workflow_dispatch");
    expect(read("ci.yml").jobs.docker?.steps?.map((step) => step.run)).toContain("npm run test:docker");
    expect(readFileSync(resolve("docker/cli-image.test.ts"), "utf8")).toContain('"Dockerfile.cli"');
  });

  it("has no more access than that needs", () => {
    expect(workflow().permissions).toEqual({ contents: "read" });
    expect(workflow().jobs.update?.permissions).toEqual({
      contents: "write",
      "pull-requests": "write",
      actions: "write",
    });
  });
});
