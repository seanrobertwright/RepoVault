// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGolden } from "../golden";

const DIFFERENCES = [{ title: "Status", reason: "Because", cases: ["tags/listed"] }];

describe("golden files", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "repovault-golden-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const golden = (update: boolean) => createGolden({ dir, update, differences: DIFFERENCES });
  const read = (file: string) => JSON.parse(readFileSync(join(dir, file), "utf8"));

  it("never writes a file without the update flag", () => {
    expect(() => golden(false).expected("tags/new", { status: 200 })).toThrow(/npm run contract -- -u/);
    expect(readdirSync(dir)).toEqual([]);
    golden(true).expected("tags/new", { status: 200 });
    expect(golden(false).expected("tags/new", { status: 500 })).toEqual({ status: 200 });
    expect(read("tags/new.json")).toEqual({ status: 200 });
  });

  it("records a case again with the update flag", () => {
    golden(true).expected("tags/same", { status: 200 });
    expect(golden(true).expected("tags/same", { status: 404 })).toEqual({ status: 404 });
    expect(read("tags/same.json")).toEqual({ status: 404 });
  });

  it("keeps a case listed in the intended differences in its .rust.json file", () => {
    golden(true).expected("tags/listed", { status: 404 });
    expect(read("tags/listed.rust.json")).toEqual({ status: 404 });
    expect(existsSync(join(dir, "tags/listed.json"))).toBe(false);
    expect(golden(false).expected("tags/listed", { status: 1 })).toEqual({ status: 404 });
  });

  it("finds files that belong to no case, and removes them only with the update flag", () => {
    for (const name of ["tags/gone", "tags/listed", "tags/same"]) golden(true).expected(name, 1);
    // What Next.js answered to a listed case, before the Rust server was the only backend.
    writeFileSync(join(dir, "tags/listed.json"), "1\n");
    const cases = ["tags/listed", "tags/same"];

    expect(golden(false).leftOver(cases).sort()).toEqual(["tags/gone.json", "tags/listed.json"]);
    expect(golden(true).leftOver(cases)).toEqual([]);
    expect(existsSync(join(dir, "tags/gone.json"))).toBe(false);
    expect(existsSync(join(dir, "tags/listed.json"))).toBe(false);
    expect(existsSync(join(dir, "tags/listed.rust.json"))).toBe(true);
  });

  it("makes the folders it records in", () => {
    mkdirSync(join(dir, "tags"));
    golden(true).expected("deep/down/case", 1);
    expect(read("deep/down/case.json")).toBe(1);
  });
});
