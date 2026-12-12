// The last Node release (1.x). Users must install it before 2.0.0, which moves to Rust.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");

/** The version of the Cargo workspace, which the About page shows. */
const version = /^\[workspace\.package\]\n(?:(?!\[).*\n)*?version = "([^"]+)"/m.exec(read("Cargo.toml"))?.[1];

it("is a 1.x version, the same in Cargo and npm", () => {
  expect(version).toMatch(/^1\.\d+\.\d+$/);
  expect(JSON.parse(read("package.json")).version).toBe(version);
  const lock = JSON.parse(read("package-lock.json"));
  expect(lock.version).toBe(version);
  expect(lock.packages[""].version).toBe(version);
  for (const crate of ["repovault-core", "repovault-desktop", "repovault-server"]) {
    expect(read("Cargo.lock")).toContain(`name = "${crate}"\nversion = "${version}"\n`);
  }
});

describe("the release notes", () => {
  const notes = () => read(`docs/releases/v${version}.md`);

  it("say to install this version before 2.0.0", () => {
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

describe("the Prisma schema", () => {
  it("says where it lives that it is frozen from this release", () => {
    const schema = read("prisma/schema.prisma");
    expect(schema.split("\n\n")[0]).toMatch(/^\/\/ .*frozen/im);
    expect(schema.split("\n\n")[0]).toContain(`${version}`);
    expect(read("prisma/README.md")).toMatch(/frozen/i);
  });
});

describe("the frozen schema and migrations", () => {
  /** Every file in prisma/ but its README, with its path, oldest migration first. */
  function fingerprint() {
    const files = readdirSync("prisma", { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).replaceAll("\\", "/"))
      .filter((file) => file !== "prisma/README.md")
      .sort();
    const hash = createHash("sha256");
    for (const file of files) hash.update(`${file}\n${read(file)}`);
    return hash.digest("hex");
  }

  it("haven't changed since 1.1.0", () => {
    // Read prisma/README.md before you change this.
    expect(fingerprint(), "prisma/ is frozen: 2.0.0 refuses databases with another schema").toBe(
      "6de813722baf2e95e066a1039ac580ac07add214da9796b357f55dca30d66f4e",
    );
  });
});
