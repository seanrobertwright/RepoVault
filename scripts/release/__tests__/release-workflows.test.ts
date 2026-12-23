// @vitest-environment node
// The release and Publish workflows. Their scripts have their own tests; these check that
// the workflows run them, in the right order, with no more access than they need.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { RELEASE_TEST_JOBS } from "../release-tests-status.mjs";

const DIR = resolve(".github/workflows");

interface Step {
  if?: string;
  name?: string;
  id?: string;
  uses?: string;
  run?: string;
  shell?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}
interface Job {
  needs?: string | string[];
  if?: string;
  environment?: string | { name: string };
  permissions?: Record<string, string>;
  strategy?: { matrix?: { include?: Array<Record<string, string>> } };
  "runs-on"?: string;
  env?: Record<string, string>;
  steps?: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  env?: Record<string, string>;
  jobs: Record<string, Job>;
}

const text = (file: string) => readFileSync(join(DIR, file), "utf8");
const read = (file: string) => parse(text(file)) as Workflow;
const needs = (job: Job) => [job.needs ?? []].flat();
const commands = (job: Job | undefined) => (job?.steps ?? []).map((step) => step.run ?? "").join("\n");
const LINUX = "${{ vars.RELEASE_RUNNER || vars.LINUX_RUNNER || 'ubuntu-24.04' }}";
const WINDOWS = "${{ vars.WINDOWS_RUNNER || 'windows-2025' }}";
/** The first step of `job` whose command contains `pattern`. */
const step = (workflow: Workflow, job: string, pattern: string) =>
  (workflow.jobs[job]?.steps ?? []).find((found) => (found.run ?? "").includes(pattern));
const environment = (job: Job) =>
  typeof job.environment === "string" ? job.environment : job.environment?.name;

/** The jobs that `job` waits for, directly or not. */
function before(workflow: Workflow, job: string): Set<string> {
  const found = new Set<string>();
  const visit = (name: string) => {
    for (const need of needs(workflow.jobs[name])) {
      if (!found.has(need)) {
        found.add(need);
        visit(need);
      }
    }
  };
  visit(job);
  return found;
}

describe("the release workflow", () => {
  const release = read("release.yml");

  it("starts only when a version tag is pushed, never for a pull request or a branch", () => {
    expect(Object.keys(release.on)).toEqual(["push"]);
    expect(release.on.push).toEqual({ tags: ["v[0-9]+.[0-9]+.[0-9]+", "v[0-9]+.[0-9]+.[0-9]+-trial.[0-9]+"] });
  });

  it("checks the tag first, and builds nothing until it passed", () => {
    expect(commands(release.jobs.check)).toContain("node scripts/release/check-tag.mjs");
    expect(commands(release.jobs.check)).toContain("check-runs?check_name=ci-ok");
    for (const job of Object.keys(release.jobs).filter((name) => name !== "check")) {
      expect(before(release, job)).toContain("check");
    }
  });

  it("builds the installer on Windows and each image on a runner of its own platform, or under emulation", () => {
    expect(release.jobs.desktop["runs-on"]).toBe(WINDOWS);
    expect(commands(release.jobs.desktop)).toContain("npm run build:installer");
    expect(release.jobs.docker.strategy?.matrix?.include).toEqual([
      { platform: "linux/amd64", runner: "ubuntu-24.04" },
      { platform: "linux/arm64", runner: "ubuntu-24.04-arm" },
    ]);
    expect(release.jobs.docker["runs-on"]).toBe("${{ vars.RELEASE_RUNNER || vars.LINUX_RUNNER || matrix.runner }}");
    expect(commands(release.jobs.docker)).toContain('--platform "$PLATFORM"');
    const emulate = step(release, "docker", "tonistiigi/binfmt");
    expect(emulate?.if).toBe("matrix.platform == 'linux/arm64' && runner.arch != 'ARM64'");
    expect(emulate?.run).toMatch(/tonistiigi\/binfmt:[^@\s]+@sha256:[0-9a-f]{64} --install arm64/);
  });

  it("removes the image builder it made, even when the build failed", () => {
    expect(commands(release.jobs.docker)).toContain('docker buildx create --name "$BUILDER"');
    const remove = step(release, "docker", 'docker buildx rm "$BUILDER"');
    expect(remove?.if).toBe("${{ always() }}");
  });

  it("runs every other job on the runner the repository variables name, as CI does", () => {
    for (const [name, job] of Object.entries(release.jobs)) {
      if (name === "docker") continue;
      expect([LINUX, WINDOWS], name).toContain(job["runs-on"]);
    }
  });

  it("gives the image only its candidate tag, never a version or latest", () => {
    expect(release.env?.IMAGE).toBe("ghcr.io/seanrobertwright/repovault");
    const image = commands(release.jobs.image);
    expect(image).toContain('docker buildx imagetools create --tag "$IMAGE:$IMAGE_TAG"');
    expect(text("release.yml")).not.toMatch(/:latest\b/);
    expect(release.jobs.image.env?.IMAGE_TAG).toBe("${{ needs.check.outputs.image-tag }}");
  });

  it("checks that nothing it built has a Windows code signature", () => {
    expect(commands(release.jobs.desktop)).toContain("Get-AuthenticodeSignature");
  });

  it("signs the installer, checks the signature, and only then makes the draft", () => {
    const steps = release.jobs.release.steps ?? [];
    const at = (pattern: string) => steps.findIndex((step) => (step.run ?? "").includes(pattern));
    const sign = at("cargo-tauri signer sign");
    const manifest = at("scripts/release/update-manifest.mjs");
    const draft = at("gh release create");
    expect(sign).toBeGreaterThan(-1);
    expect(manifest).toBeGreaterThan(sign);
    expect(draft).toBeGreaterThan(manifest);
    expect(steps[draft].run).toContain("--draft");
    expect(before(release, "release")).toEqual(new Set(["check", "desktop", "docker", "image"]));
  });

  it("starts the notes from the pull requests merged since the last release", () => {
    const run = commands(release.jobs.release);
    expect(run).toMatch(/gh pr list[^|]*--state merged[^|]*\|\s*node scripts\/release\/notes\.mjs/);
    expect(run).toContain("--notes-file notes.md");
  });

  it("puts trials in a draft marked as a pre-release", () => {
    expect(commands(release.jobs.release)).toContain("--prerelease");
  });
});

describe("the release tests", () => {
  const release = read("release.yml");
  const TESTS = RELEASE_TEST_JOBS;

  it("mark the tag's tests as running before anything is built, so an older result never stands", () => {
    const pending = step(release, "check", "/statuses/");
    // The status's name comes from the script that names it for Publish too.
    expect(pending?.run).toMatch(/node scripts\/release\/release-tests\.mjs "\$TAG" [^|]*--pending[^]*--input/);
    expect(pending?.run).not.toContain("release-tests/$TAG");
    expect(release.jobs.check.permissions?.statuses).toBe("write");
  });

  it("update the installer from the previous release in the releases repo that has an installer", () => {
    const find = step(release, "previous", "previous-release.mjs");
    expect(find?.run).toMatch(/gh api --paginate "repos\/\$RELEASES_REPO\/releases"/);
    expect(find?.run).toContain("(.draft or .prerelease) | not");
    expect(find?.run).toContain('_x64-setup.exe")');
    // GitHub sets pipefail only for an explicit bash, so a failed listing can't find nothing.
    expect(find?.shell).toBe("bash");
    expect(before(release, "previous")).toContain("check");
  });

  it("make a second installer with a lower version, for the first release", () => {
    const steps = release.jobs.desktop.steps ?? [];
    const candidate = steps.findIndex((found) => found.with?.name === "installer");
    const older = steps.findIndex((found) => (found.run ?? "").includes("cargo tauri bundle"));
    expect(older).toBeGreaterThan(candidate);
    expect(steps[older].run).toContain('{"version":"0.0.1"}');
    expect(steps.some((found) => found.with?.name === "older-test-installer")).toBe(true);
  });

  it("install, update and uninstall on Windows, from the previous release or the older build", () => {
    const job = release.jobs["installer-tests"];
    expect(job["runs-on"]).toBe(WINDOWS);
    const clear = step(release, "installer-tests", "-RemoveLeftovers");
    expect(clear?.if).toBe("runner.environment == 'self-hosted'");
    expect(needs(job)).toEqual(expect.arrayContaining(["desktop", "previous"]));
    const run = commands(job);
    expect(run).toContain("gh release download");
    expect(run).toContain("scripts/installer/check.ps1");
    expect(run).toContain("-OlderInstaller");
    expect(run).toContain("npm ci");
  });

  it("start the candidate image on an empty volume, the previous image's and a 1.x one", () => {
    const job = release.jobs["docker-tests"];
    expect(needs(job)).toEqual(expect.arrayContaining(["image"]));
    expect(needs(job)).not.toContain("previous");
    const find = step(release, "docker-tests", "previous-release.mjs");
    expect(find?.run).toMatch(/skopeo list-tags "docker:\/\/\$IMAGE"/);
    expect(find?.shell).toBe("bash");
    const tests = step(release, "docker-tests", "npm run test:docker");
    expect(tests?.env?.PREVIOUS).toBe(`\${{ steps.${find?.id}.outputs.version }}`);
    expect(tests?.run).toContain("docker/release.test.ts");
    expect(tests?.run).toContain("docker/upgrade.test.ts");
    expect(tests?.env?.REPOVAULT_TEST_IMAGE).toBe("${{ env.IMAGE }}:${{ needs.check.outputs.image-tag }}");
    expect(commands(job)).toContain("REPOVAULT_PREVIOUS_IMAGE");
    expect(job.permissions?.packages).toBe("read");
  });

  it("run Playwright and the contract suite", () => {
    const browser = commands(release.jobs["browser-tests"]);
    expect(browser).toContain("npm run test:e2e");
    expect(browser).toContain("npm run test:e2e:shell");
    const contract = commands(release.jobs["contract-tests"]);
    expect(contract).toContain("npm run contract:coverage");
    expect(contract).toContain("npm run contract");
  });

  it("record one status from all of them, even when one failed or never ran", () => {
    const job = release.jobs["release-tests"];
    expect(needs(job).sort()).toEqual([...TESTS].sort());
    expect(job.if).toBe("${{ always() }}");
    expect(job.permissions).toEqual({ contents: "read", statuses: "write" });
    const record = step(release, "release-tests", "scripts/release/release-tests.mjs");
    expect(record?.env?.NEEDS).toBe("${{ toJSON(needs) }}");
    expect(record?.run).toContain("/statuses/");
  });

  it("run every test job after the tag was checked", () => {
    for (const job of TESTS) {
      expect(before(release, job)).toContain("check");
    }
  });
});

describe("Publish", () => {
  const publish = read("publish.yml");
  const run = commands(publish.jobs.publish);

  it("is started by hand, and asks the owner to confirm each item of the checklist", () => {
    expect(Object.keys(publish.on)).toEqual(["workflow_dispatch"]);
    const { inputs } = publish.on.workflow_dispatch as {
      inputs: Record<string, { type: string; required: boolean; default: boolean }>;
    };
    expect(Object.keys(inputs).sort()).toEqual(
      [
        "signed-in-with-github",
        "chatted-with-each-ai-provider",
        "updated-and-restarted",
        "saw-a-notification",
        "checked-the-installer",
      ].sort(),
    );
    for (const input of Object.values(inputs)) {
      expect(input).toMatchObject({ type: "boolean", required: true, default: false });
    }
  });

  it("refuses first of all unless the repository's owner started it", () => {
    const [first] = publish.jobs.publish.steps ?? [];
    expect(first.env).toEqual({
      STARTED_BY: "${{ github.triggering_actor }}",
      OWNER: "${{ github.repository_owner }}",
    });
    expect(first.run).toContain('if [ "$STARTED_BY" != "$OWNER" ]; then');
    expect(first.run).toContain("exit 1");
  });

  it("refuses before changing anything unless the checks pass", () => {
    const steps = publish.jobs.publish.steps ?? [];
    const check = steps.findIndex((step) => (step.run ?? "").includes("node scripts/release/publish-check.mjs"));
    const firstChange = steps.findIndex((step) => /gh release (edit|upload)|imagetools create/.test(step.run ?? ""));
    expect(check).toBeGreaterThan(-1);
    expect(firstChange).toBeGreaterThan(check);
    expect(steps[check].env?.INPUTS).toBe("${{ toJSON(inputs) }}");
    expect(run).toContain("/status");
  });

  it("refuses before changing anything unless the releases repo has the app's privacy note", () => {
    const steps = publish.jobs.publish.steps ?? [];
    const check = steps.findIndex((step) => (step.run ?? "").includes("node scripts/release/privacy-note.mjs"));
    const firstChange = steps.findIndex((step) => /gh release (edit|upload)|imagetools create/.test(step.run ?? ""));
    expect(check).toBeGreaterThan(-1);
    expect(firstChange).toBeGreaterThan(check);
    expect(steps[check].run).toContain('"repos/$RELEASES_REPO/contents/PRIVACY.md"');
    expect(steps[check].run).toContain("src/components/about/privacy-note.md");
  });

  it("gives the candidate image its version tag without building it again", () => {
    expect(run).toContain('docker buildx imagetools create --tag "$IMAGE:$VERSION" "$IMAGE:$VERSION-candidate"');
    expect(run).not.toMatch(/docker (buildx )?build /);
    expect(text("publish.yml")).not.toMatch(/:latest\b/);
  });

  it("rebuilds the manifest from the edited notes, then releases the draft", () => {
    expect(run).toContain("scripts/release/update-manifest.mjs");
    expect(run).toContain("gh release upload");
    expect(run).toContain("--draft=false");
  });
});

describe("the updater key", () => {
  const files = readdirSync(DIR);

  it("is checked against the key installed apps trust, which differs only while a new key takes over", () => {
    const manifestSteps = ["release.yml", "publish.yml"].flatMap((file) =>
      Object.values(read(file).jobs).flatMap((job) =>
        (job.steps ?? []).filter((step) => (step.run ?? "").includes("scripts/release/update-manifest.mjs")),
      ),
    );
    expect(manifestSteps).toHaveLength(2);
    for (const step of manifestSteps) {
      expect(step.env?.REPOVAULT_UPDATER_PUBLIC_KEY).toBe(
        "${{ vars.UPDATER_TRUSTED_KEY || vars.UPDATER_PUBLIC_KEY }}",
      );
    }
    // The app is always built with the newest key.
    const build = read("release.yml").jobs.desktop.steps?.find((step) => step.run === "npm run build:installer");
    expect(build?.env?.REPOVAULT_UPDATER_PUBLIC_KEY).toBe("${{ vars.UPDATER_PUBLIC_KEY }}");
  });

  it("is read only by the release job, in the release environment, on version tags", () => {
    const readers = files.flatMap((file) =>
      Object.entries(read(file).jobs)
        .filter(([, job]) => JSON.stringify(job).includes("secrets.TAURI_SIGNING_PRIVATE_KEY"))
        .map(([name, job]) => ({ file, name, environment: environment(job) })),
    );
    expect(readers).toEqual([{ file: "release.yml", name: "release", environment: "release" }]);
  });

  it("is given only to the step that signs", () => {
    const steps = (read("release.yml").jobs.release.steps ?? []).filter((step) =>
      JSON.stringify(step).includes("TAURI_SIGNING_PRIVATE_KEY"),
    );
    expect(steps).toHaveLength(1);
    expect(steps[0].run).toContain("cargo-tauri signer sign");
    expect(JSON.stringify(read("release.yml").jobs.release.env ?? {})).not.toContain("secrets.");
  });
});

describe.each(readdirSync(DIR))("workflow %s", (file) => {
  const workflow = read(file);

  it("never asks for an identity token", () => {
    const all = [workflow.permissions, ...Object.values(workflow.jobs).map((job) => job.permissions)];
    for (const permissions of all) expect(Object.keys(permissions ?? {})).not.toContain("id-token");
  });
});

describe.each(["release.yml", "publish.yml"])("%s", (file) => {
  const workflow = read(file);

  it("can only read the repository, unless a job asks for more", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
  });

  it("lets every job that checks out read the repository", () => {
    for (const job of Object.values(workflow.jobs)) {
      if (job.steps?.some((step) => step.uses?.startsWith("actions/checkout@")) && job.permissions) {
        expect(job.permissions.contents).toBe("read");
      }
    }
  });

  it("keeps no Git credentials after checkout", () => {
    for (const job of Object.values(workflow.jobs)) {
      for (const step of job.steps ?? []) {
        if (step.uses?.startsWith("actions/checkout@")) expect(step.with?.["persist-credentials"]).toBe(false);
      }
    }
  });
});

describe("the desktop build", () => {
  const configs = ["tauri.conf.json", "tauri.installer.conf.json"].map((name) =>
    readFileSync(resolve("crates/desktop", name), "utf8"),
  );

  it("has no Windows code signature, so the app, installer and uninstaller stay unsigned", () => {
    for (const config of configs) {
      expect(config).not.toMatch(/certificateThumbprint|signCommand|timestampUrl/);
    }
  });
});
