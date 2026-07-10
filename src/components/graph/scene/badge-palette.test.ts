import { describe, it, expect } from "vitest";
import { COMMIT_TYPES } from "@/lib/graph/classifier/types";
import {
  BADGE_COLORS,
  badgeColorForType,
  primaryType,
  typedCommitCount,
} from "./badge-palette";

// The fixed 11-type semantic palette (D-13) is theme-INDEPENDENT: badge meaning
// must stay learnable, so these hexes never change when a theme re-tints the
// lanes. Pixi-free so it runs in jsdom (RESEARCH Pitfall 5).

describe("BADGE_COLORS palette (D-13)", () => {
  it("maps exactly the 11 COMMIT_TYPES — no missing, no extra keys", () => {
    expect(Object.keys(BADGE_COLORS).sort()).toEqual([...COMMIT_TYPES].sort());
  });

  it("pins each type to its fixed UI-SPEC hex", () => {
    expect(badgeColorForType("feat")).toBe(0x22c55e);
    expect(badgeColorForType("fix")).toBe(0xef4444);
    expect(badgeColorForType("refactor")).toBe(0xa855f7);
    expect(badgeColorForType("perf")).toBe(0xeab308);
    expect(badgeColorForType("docs")).toBe(0x3b82f6);
    expect(badgeColorForType("test")).toBe(0x14b8a6);
    expect(badgeColorForType("build")).toBe(0x94a3b8);
    expect(badgeColorForType("ci")).toBe(0x6366f1);
    expect(badgeColorForType("chore")).toBe(0x71717a);
    expect(badgeColorForType("security")).toBe(0xd946ef);
    expect(badgeColorForType("revert")).toBe(0xf97316);
  });

  it("returns a defined neutral fallback for an unknown/empty type (never NaN)", () => {
    const fallback = badgeColorForType("not-a-type");
    expect(Number.isNaN(fallback)).toBe(false);
    expect(typeof fallback).toBe("number");
    expect(badgeColorForType("")).toBe(fallback);
  });
});

describe("primaryType (parse CommitClassification.types JSON)", () => {
  it("returns the first entry of a non-empty types array", () => {
    expect(primaryType('["feat","refactor"]')).toBe("feat");
    expect(primaryType('["security"]')).toBe("security");
  });

  it("returns null for empty array, invalid JSON, or nullish input (never throws)", () => {
    expect(primaryType("[]")).toBeNull();
    expect(primaryType("not-json")).toBeNull();
    // @ts-expect-error — exercising the runtime nullish guard
    expect(primaryType(null)).toBeNull();
    // @ts-expect-error — exercising the runtime nullish guard
    expect(primaryType(undefined)).toBeNull();
    expect(primaryType('{"not":"an array"}')).toBeNull();
    expect(primaryType("[123]")).toBeNull(); // non-string first entry
  });
});

describe("typedCommitCount (badge-visibility diagnostic, GRAPH-10)", () => {
  it("counts only entries with a usable primary type", () => {
    const meta = [
      { types: '["feat"]' }, // usable
      { types: '["fix","docs"]' }, // usable
      { types: "[]" }, // empty → not usable
      { types: null }, // null → not usable
    ];
    expect(typedCommitCount(meta)).toBe(2);
  });

  it("returns 0 when every entry is empty/null (the confirmed data condition)", () => {
    expect(typedCommitCount([{ types: "[]" }, { types: null }])).toBe(0);
    expect(typedCommitCount([])).toBe(0);
  });
});
