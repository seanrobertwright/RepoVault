// @vitest-environment node
import { describe, it, expect } from "vitest";
import { isValidShaParam, resolveCommitSha } from "./commit-sha";
import type { GraphPosition as Position } from "@/generated/api-types";

// T-24-06-01: `commit-sha.ts` is the ONLY interpreter of the attacker-controllable
// `?c=` value. These pure tests are the security gate — a malformed or foreign sha
// MUST resolve to null so it is never passed to useCommitDetail, the router, or any
// Prisma/fetch call. Pure logic → node env (no jsdom needed).

const pos = (sha: string): Position => ({
  sha,
  laneIdx: 0,
  row: 0,
  unreachable: false,
});

const FULL_A = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0"; // 40 hex
const FULL_B = "b0a9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1"; // 40 hex, distinct prefix
const positions: Position[] = [pos(FULL_A), pos(FULL_B)];

describe("isValidShaParam", () => {
  it("accepts 7-char lowercase hex", () => {
    expect(isValidShaParam("a1b2c3d")).toBe(true);
  });

  it("accepts uppercase hex (lowercased first)", () => {
    expect(isValidShaParam("A1B2C3D")).toBe(true);
  });

  it("accepts a full 40-char sha", () => {
    expect(isValidShaParam(FULL_A)).toBe(true);
  });

  it("rejects fewer than 7 chars", () => {
    expect(isValidShaParam("abc")).toBe(false);
  });

  it("rejects more than 40 chars", () => {
    expect(isValidShaParam("a".repeat(41))).toBe(false);
  });

  it("rejects path-traversal payloads", () => {
    expect(isValidShaParam("../etc")).toBe(false);
  });

  it("rejects markup payloads", () => {
    expect(isValidShaParam("<script>")).toBe(false);
  });

  it("rejects the empty string", () => {
    expect(isValidShaParam("")).toBe(false);
  });

  it("rejects non-hex chars", () => {
    expect(isValidShaParam("g1b2c3d")).toBe(false);
  });
});

describe("resolveCommitSha", () => {
  it("returns null for a null param", () => {
    expect(resolveCommitSha(null, positions)).toBeNull();
  });

  it("returns null for a markup payload (invalid, never interpreted)", () => {
    expect(resolveCommitSha("<script>", positions)).toBeNull();
  });

  it("returns the full sha for an exact match", () => {
    expect(resolveCommitSha(FULL_A, positions)).toBe(FULL_A);
  });

  it("returns the full sha for a unique short prefix", () => {
    expect(resolveCommitSha(FULL_A.slice(0, 7), positions)).toBe(FULL_A);
  });

  it("returns the full sha for an uppercase prefix", () => {
    expect(resolveCommitSha(FULL_A.slice(0, 7).toUpperCase(), positions)).toBe(
      FULL_A
    );
  });

  it("returns null for a well-formed but FOREIGN sha (IDOR defense)", () => {
    const foreign = "c".repeat(40);
    expect(resolveCommitSha(foreign, positions)).toBeNull();
  });

  it("returns null for an ambiguous prefix matching two positions", () => {
    const shared = "deadbeef0000000000000000000000000000000";
    const two: Position[] = [pos(shared + "1"), pos(shared + "2")];
    // 7-char prefix "deadbee" matches both → ambiguous → null.
    expect(resolveCommitSha("deadbee", two)).toBeNull();
  });
});
