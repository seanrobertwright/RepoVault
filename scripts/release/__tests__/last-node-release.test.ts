// The last Node release, 1.1.0. Users must install it before 2.0.0, which moves to Rust.
// Its notes stay in the repo, and the upgrade guide links to them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");

/** The version of the Cargo workspace, which the About page shows. */
const version = /^\[workspace\.package\]\n(?:(?!\[).*\n)*?version = "([^"]+)"/m.exec(read("Cargo.toml"))?.[1];

it("has the same version in Cargo and npm", () => {
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  expect(JSON.parse(read("package.json")).version).toBe(version);
  const lock = JSON.parse(read("package-lock.json"));
  expect(lock.version).toBe(version);
  expect(lock.packages[""].version).toBe(version);
  const cargoLock = read("Cargo.lock");
  for (const crate of ["repovault-core", "repovault-desktop", "repovault-server"]) {
    expect(cargoLock).toContain(`name = "${crate}"\nversion = "${version}"\n`);
  }
});

describe("the release notes of 1.1.0", () => {
  const notes = () => read("docs/releases/v1.1.0.md");

  it("say to install it before 2.0.0", () => {
    expect(notes()).toMatch(/install[^.]*\bbefore\b[^.]*`2\.0\.0`/i);
  });

  it("give databases made with db push the manual step, with its commands", () => {
    expect(notes()).toContain("prisma db push");
    expect(notes()).toContain("docker compose run --rm --no-deps app prisma db push");
    expect(notes()).toContain("docker compose run --rm --no-deps app record-migrations");
    expect(notes()).toContain("--accept-data-loss");
  });

  it("warn that people sharing one web instance share AI keys, spend and cached GitHub data until 2.0.0", () => {
    const warning = notes()
      .split(/\n{2,}/)
      .find((paragraph) => /shar/i.test(paragraph) && paragraph.includes("`2.0.0`"));
    expect(warning).toBeDefined();
    expect(warning).toMatch(/AI keys?/);
    expect(warning).toMatch(/spend/);
    expect(warning).toMatch(/cached GitHub/);
  });
});
