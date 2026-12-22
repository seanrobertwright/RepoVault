import { readFileSync } from "node:fs";
import { expect, inject, it } from "vitest";
import { docker } from "./harness";

// What the image is made of, and how Docker runs it.

const dockerfile = readFileSync("Dockerfile.app", "utf8");
const bases = [...dockerfile.matchAll(/^FROM\s+(?:--platform=\S+\s+)?(\S+)/gm)].map(([, image]) => image);

it("starts from images pinned by digest, and runs on Debian slim", () => {
  expect(bases.length).toBeGreaterThan(0);
  for (const image of bases) expect(image).toMatch(/^[^@\s]+:[^@\s]+@sha256:[0-9a-f]{64}$/);
  expect(bases.at(-1)).toMatch(/^debian:[a-z]+-slim@/);
});

it("builds for amd64 and arm64", () => {
  // Each stage runs on the platform it builds for, or on the builder's for output that
  // is the same everywhere, so each base must have both.
  for (const image of bases) {
    const index = JSON.parse(docker("buildx", "imagetools", "inspect", image, "--format", "{{json .Manifest}}"));
    const platforms = (index.manifests ?? []).map(
      ({ platform }: { platform?: { os: string; architecture: string } }) =>
        `${platform?.os}/${platform?.architecture}`,
    );
    expect(platforms, image).toEqual(expect.arrayContaining(["linux/amd64", "linux/arm64"]));
  }
});

it("runs as a user that isn't root, and checks its health with its own command", () => {
  const config = JSON.parse(docker("image", "inspect", "--format", "{{json .Config}}", inject("image")));
  expect(config.User).toBe("10001:10001");
  expect(config.Healthcheck.Test).toEqual(["CMD", "repovault", "healthcheck"]);
  // A first start backs up and migrates the database before it answers, which takes a
  // while for a large one. Docker reports nanoseconds.
  expect(config.Healthcheck.StartPeriod / 1e9).toBeGreaterThanOrEqual(10 * 60);
  expect(config.Env).toContain("HOME=/home/repovault");
});

it("has the program and CA certificates, and no Node, git or AI command-line tools", () => {
  const found = docker(
    "run",
    "--rm",
    "--entrypoint",
    "sh",
    inject("image"),
    "-c",
    "for program in repovault node npm git python3 claude codex gh agy; do command -v $program || true; done; " +
      "test -s /etc/ssl/certs/ca-certificates.crt && echo certificates",
  );
  expect(found.trim().split("\n")).toEqual(["/usr/local/bin/repovault", "certificates"]);
});

it("has RepoVault's licence and the notices for other people's software", () => {
  const found = docker(
    "run",
    "--rm",
    "--entrypoint",
    "sh",
    inject("image"),
    "-c",
    "head -n 1 /app/LICENSE; " +
      "grep -x -e 'npm packages in the user interface' -e 'Rust crates in the programs' /app/dist/third-party-notices.txt",
  );
  expect(found.trim().split(/\r?\n/)).toEqual([
    "MIT License",
    "npm packages in the user interface",
    "Rust crates in the programs",
  ]);
});
