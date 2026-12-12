// The last Node release (1.x). Users must install it before 2.0.0, which moves to Rust.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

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
