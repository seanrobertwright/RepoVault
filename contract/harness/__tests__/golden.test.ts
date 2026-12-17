// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGolden } from "../golden";
import type { Backend } from "../options";

const DIFFERENCES = [{ title: "Status", reason: "Because", cases: ["tags/listed"] }];

describe("golden files", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "repovault-golden-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const golden = (backend: Backend, update: boolean) =>
    createGolden({ dir, backend, update, differences: DIFFERENCES });

  it("never writes a file without the update flag", () => {
    expect(() => golden("next", false).expected("tags/new", { status: 200 })).toThrow(/npm run contract -- -u/);
    expect(readdirSync(dir)).toEqual([]);
    golden("next", true).expected("tags/new", { status: 200 });
    expect(golden("next", false).expected("tags/new", { status: 500 })).toEqual({ status: 200 });
    expect(JSON.parse(readFileSync(join(dir, "tags/new.json"), "utf8"))).toEqual({ status: 200 });
  });

  it("holds Rust to what Next.js recorded, and lets it record only listed differences", () => {
    golden("next", true).expected("tags/same", { status: 200 });
    golden("next", true).expected("tags/listed", { status: 200 });

    expect(golden("rust", true).expected("tags/same", { status: 404 })).toEqual({ status: 200 });
    expect(golden("rust", true).expected("tags/listed", { status: 404 })).toEqual({ status: 404 });
    expect(golden("rust", false).expected("tags/listed", { status: 1 })).toEqual({ status: 404 });
    expect(golden("next", false).expected("tags/listed", { status: 1 })).toEqual({ status: 200 });
    expect(() => golden("rust", true).expected("tags/unknown", { status: 200 })).toThrow(/Next\.js/);
  });

  it("uses the Rust file of a listed case that Rust answers while both backends run", () => {
    golden("next", true).expected("tags/listed", { status: 200 });
    golden("next", true).expected("tags/same", { status: 200 });

    expect(golden("next", true).expected("tags/listed", { status: 404 }, "rust")).toEqual({ status: 404 });
    expect(golden("next", false).expected("tags/listed", { status: 1 }, "rust")).toEqual({ status: 404 });
    expect(golden("next", false).expected("tags/listed", { status: 1 }, "next")).toEqual({ status: 200 });
    expect(golden("next", false).expected("tags/same", { status: 1 }, "rust")).toEqual({ status: 200 });
  });

  it("never lets Rust rewrite what Next.js recorded, but lets it record a route that only it has", () => {
    golden("next", true).expected("tags/same", { status: 200 });

    expect(golden("next", true).expected("tags/same", { status: 404 }, "rust")).toEqual({ status: 200 });
    expect(golden("next", true).expected("auth/new", { status: 302 }, "rust")).toEqual({ status: 302 });
    expect(golden("next", false).expected("auth/new", { status: 1 }, "rust")).toEqual({ status: 302 });
  });

  it("finds files that belong to no case, and removes them only with the update flag", () => {
    for (const name of ["tags/gone", "tags/listed", "tags/same"]) golden("next", true).expected(name, 1);
    golden("rust", true).expected("tags/listed", 2);
    const cases = ["tags/listed", "tags/same"];

    expect(golden("next", false).leftOver(cases)).toEqual(["tags/gone.json"]);
    expect(golden("next", true).leftOver(cases)).toEqual([]);
    expect(existsSync(join(dir, "tags/gone.json"))).toBe(false);
    expect(existsSync(join(dir, "tags/listed.rust.json"))).toBe(true);
  });
});
