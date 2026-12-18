// @vitest-environment node
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = resolve("scripts/ci/changed-jobs.mjs");

function runFor(event: string, files: string[]) {
  const { status, stdout } = spawnSync(process.execPath, [SCRIPT], {
    input: files.map((file) => `${file}\0`).join(""),
    encoding: "utf8",
    env: { ...process.env, EVENT: event },
  });
  expect(status).toBe(0);
  return stdout;
}

const run = (...files: string[]) => runFor("push", files);

describe("changed jobs", () => {
  it("skips the heavy jobs when only documentation changed", () => {
    expect(
      run("README.md", "docs/deployment-remote.md", "docs/a b.png", ".planning/STATE.md"),
    ).toBe("frontend=false\ncontract=false\ndocker=false\nrust=false\nwindows=false\n");
  });

  it.each([
    ["source", "src/lib/utils.ts"],
    ["the app image", "Dockerfile.app"],
    ["the workflow", ".github/workflows/ci.yml"],
    ["dependencies", "package-lock.json"],
    ["text under src, which the build can import", "src/content/guide.md"],
    ["text under crates, which Rust can include", "crates/core/src/prompt.md"],
    ["a script inside docs, which lint covers", "docs/example.js"],
    ["Python requirements", "python-agent/requirements.txt"],
  ])("runs them when %s changed alongside documentation", (_name, file) => {
    expect(run("README.md", file)).toContain("frontend=true\ncontract=true\ndocker=true\nrust=true\n");
  });

  it("runs them when the list of changes is empty", () => {
    expect(run()).toBe("frontend=true\ncontract=true\ndocker=true\nrust=true\nwindows=true\n");
  });

  it.each([
    "crates/desktop/tauri.conf.json",
    "crates/core/src/keys.rs",
    "Cargo.toml",
    "Cargo.lock",
    "rust-toolchain.toml",
    ".github/workflows/ci.yml",
    "scripts/installer/check.ps1",
    // The installer brings this.
    "LICENSE",
    // The Rust code or its tests read these.
    "src/shell/security-headers.json",
    "src/generated/api-types.ts",
    "prisma/migrations/20260222185148_init/migration.sql",
  ])("runs the Windows job when %s changed", (file) => {
    expect(run("src/lib/utils.ts", file)).toContain("windows=true\n");
  });

  it.each(["src/lib/utils.ts", "package-lock.json", "Dockerfile.app", "docs/Cargo.toml.ts"])(
    "skips the Windows job when only %s changed",
    (file) => {
      expect(run(file)).toContain("rust=true\nwindows=false\n");
    },
  );

  it.each(["crates/core/src/keys.rs", "Cargo.lock", ".github/workflows/ci.yml"])(
    "never runs the Windows job for a pull request, even when %s changed",
    (file) => {
      expect(runFor("pull_request", ["src/lib/utils.ts", file])).toBe(
        "frontend=true\ncontract=true\ndocker=true\nrust=true\nwindows=false\n",
      );
    },
  );

  it("runs every job, Windows included, for a manual run", () => {
    expect(runFor("workflow_dispatch", [])).toBe(
      "frontend=true\ncontract=true\ndocker=true\nrust=true\nwindows=true\n",
    );
  });
});
