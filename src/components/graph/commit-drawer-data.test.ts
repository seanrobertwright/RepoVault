// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  parseClassification,
  deriveParents,
  BADGE_COLORS,
} from "./commit-drawer-data";
import type { GraphEdge as Edge } from "@/generated/api-types";

const edge = (
  childSha: string,
  parentSha: string,
  parentIndex: number
): Edge => ({ childSha, parentSha, parentIndex, fromLane: 0, toLane: 0 });

describe("parseClassification", () => {
  it("parses valid types + domains JSON arrays", () => {
    expect(parseClassification('["feat","fix"]', '["auth","api"]')).toEqual({
      types: ["feat", "fix"],
      domains: ["auth", "api"],
    });
  });

  it("returns empty arrays for non-JSON input (never throws)", () => {
    expect(parseClassification("not json", "")).toEqual({
      types: [],
      domains: [],
    });
  });

  it("returns empty arrays for nullish input", () => {
    expect(parseClassification(null, undefined)).toEqual({
      types: [],
      domains: [],
    });
  });

  it("ignores non-array / non-string entries", () => {
    expect(parseClassification('{"a":1}', "[1,2,\"ui\"]")).toEqual({
      types: [],
      domains: ["ui"],
    });
  });
});

describe("deriveParents", () => {
  it("returns parent shas of the sha ordered by parentIndex", () => {
    const edges = [
      edge("c", "p1", 0),
      edge("c", "p2", 1),
      edge("x", "p3", 0),
    ];
    expect(deriveParents(edges, "c")).toEqual(["p1", "p2"]);
  });

  it("orders by parentIndex regardless of input order", () => {
    const edges = [edge("c", "p2", 1), edge("c", "p1", 0)];
    expect(deriveParents(edges, "c")).toEqual(["p1", "p2"]);
  });

  it("returns [] for a null sha", () => {
    expect(deriveParents([edge("c", "p1", 0)], null)).toEqual([]);
  });
});

describe("BADGE_COLORS", () => {
  it("pins the fixed UI-SPEC hexes for all 11 types", () => {
    expect(BADGE_COLORS.feat).toBe("#22c55e");
    expect(BADGE_COLORS.fix).toBe("#ef4444");
    expect(BADGE_COLORS.security).toBe("#d946ef");
    expect(BADGE_COLORS.revert).toBe("#f97316");
    expect(Object.keys(BADGE_COLORS)).toHaveLength(11);
  });
});
