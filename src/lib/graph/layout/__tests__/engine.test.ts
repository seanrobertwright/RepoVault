// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { layout } from "@/lib/graph/layout";
import type { LayoutCommit, LayoutInput } from "@/lib/graph/layout";

/**
 * Engine snapshot + invariant suite (LAYOUT-01/02/04/05/06/07/09, D-01/D-04).
 * The committed __snapshots__/engine.test.ts.snap is the byte-identical lock
 * for LAYOUT-02: a second `vitest run` must pass with no `-u`.
 */

const FX = join(process.cwd(), "src", "__tests__", "fixtures", "layout");

interface Fixture {
  name: string;
  commits: LayoutCommit[];
  refs: LayoutInput["refs"];
}

function loadFixture(name: string): Fixture {
  return JSON.parse(readFileSync(join(FX, `${name}.json`), "utf8")) as Fixture;
}

function toInput(fx: Fixture): LayoutInput {
  return { commits: fx.commits, refs: fx.refs };
}

const FIXTURE_NAMES = [
  "linear",
  "single-merge",
  "octopus",
  "orphan",
  "force-pushed",
] as const;

describe("layout engine snapshots (LAYOUT-02/09)", () => {
  it.each(FIXTURE_NAMES.map((n) => [n]))(
    "%s fixture produces a stable layout snapshot",
    (name) => {
      const result = layout(toInput(loadFixture(name)));
      expect(result).toMatchSnapshot();
    }
  );
});

describe("determinism (LAYOUT-02)", () => {
  it("is deeply equal across two runs on every fixture", () => {
    for (const name of FIXTURE_NAMES) {
      const input = toInput(loadFixture(name));
      expect(layout(input)).toEqual(layout(input));
    }
  });
});

describe("first-parent trunk (LAYOUT-04)", () => {
  it("linear: all commits share lane 0 and laneCount is 1", () => {
    const result = layout(toInput(loadFixture("linear")));
    expect(result.laneCount).toBe(1);
    expect(result.positions.every((p) => p.laneIdx === 0)).toBe(true);
    expect(result.positions).toHaveLength(5);
  });

  it("single-merge: the merge child and its first parent share a lane", () => {
    const fx = loadFixture("single-merge");
    const result = layout(toInput(fx));
    const merge = fx.commits.find((c) => c.parentShas.length > 1)!;
    const firstParentSha = merge.parentShas[0];
    const mergePos = result.positions.find((p) => p.sha === merge.sha)!;
    const parentPos = result.positions.find((p) => p.sha === firstParentSha)!;
    expect(mergePos.laneIdx).toBe(parentPos.laneIdx);
  });
});

describe("lane reuse keeps laneCount minimal (LAYOUT-05)", () => {
  it("single-merge: the side lane is reused so laneCount stays 2", () => {
    const result = layout(toInput(loadFixture("single-merge")));
    expect(result.laneCount).toBe(2);
  });
});

describe("octopus merge (LAYOUT-06)", () => {
  it("the 3-parent merge yields 3 edges with 3 distinct toLane values", () => {
    const fx = loadFixture("octopus");
    const result = layout(toInput(fx));
    const merge = fx.commits.find((c) => c.parentShas.length === 3)!;
    const mergeEdges = result.edges.filter((e) => e.childSha === merge.sha);
    expect(mergeEdges).toHaveLength(3);
    const toLanes = new Set(mergeEdges.map((e) => e.toLane));
    expect(toLanes.size).toBe(3);
    // Every octopus parent is represented (no parent dropped).
    expect(new Set(mergeEdges.map((e) => e.parentSha))).toEqual(
      new Set(merge.parentShas)
    );
  });
});

describe("orphan bands occupy disjoint lane ranges (LAYOUT-07)", () => {
  it("the two weakly-connected components share no lane index", () => {
    const result = layout(toInput(loadFixture("orphan")));
    // Fixture components: main history (c*) and the orphan branch (d*).
    const mainLanes = new Set(
      result.positions.filter((p) => p.sha.startsWith("c")).map((p) => p.laneIdx)
    );
    const orphanLanes = new Set(
      result.positions.filter((p) => p.sha.startsWith("d")).map((p) => p.laneIdx)
    );
    for (const l of orphanLanes) expect(mainLanes.has(l)).toBe(false);
    expect(mainLanes.size).toBeGreaterThan(0);
    expect(orphanLanes.size).toBeGreaterThan(0);
  });
});

describe("unreachable pass-through (D-04)", () => {
  it("force-pushed: every position carries its input unreachable flag", () => {
    const fx = loadFixture("force-pushed");
    const result = layout(toInput(fx));
    const inputBySha = new Map(fx.commits.map((c) => [c.sha, c.unreachable]));
    for (const p of result.positions) {
      expect(p.unreachable).toBe(inputBySha.get(p.sha));
    }
    const unreachableCount = result.positions.filter((p) => p.unreachable).length;
    expect(unreachableCount).toBeGreaterThanOrEqual(2);
  });
});

describe("frozen lock-and-append constraint (D-01)", () => {
  it("keeps frozen laneIdx/row and appends the new tip above max frozen row", () => {
    const base: LayoutInput = {
      commits: [
        { sha: "a1", committerDate: 1700000000000, parentShas: [], unreachable: false },
        { sha: "a2", committerDate: 1700000060000, parentShas: ["a1"], unreachable: false },
        { sha: "a3", committerDate: 1700000120000, parentShas: ["a2"], unreachable: false },
      ],
      refs: { branches: [{ name: "main", headSha: "a3", isDefault: true }], tags: [] },
    };

    const first = layout(base);
    const p1 = first.positions.find((p) => p.sha === "a1")!;
    const p2 = first.positions.find((p) => p.sha === "a2")!;

    // Freeze a subset of the first result, then add a new tip commit a4.
    const frozen = new Map<string, { laneIdx: number; row: number }>([
      ["a1", { laneIdx: p1.laneIdx, row: p1.row }],
      ["a2", { laneIdx: p2.laneIdx, row: p2.row }],
    ]);
    const appended: LayoutInput = {
      commits: [
        ...base.commits,
        { sha: "a4", committerDate: 1700000180000, parentShas: ["a3"], unreachable: false },
      ],
      refs: { branches: [{ name: "main", headSha: "a4", isDefault: true }], tags: [] },
    };

    const second = layout(appended, frozen);
    const f1 = second.positions.find((p) => p.sha === "a1")!;
    const f2 = second.positions.find((p) => p.sha === "a2")!;
    expect(f1).toMatchObject({ laneIdx: p1.laneIdx, row: p1.row });
    expect(f2).toMatchObject({ laneIdx: p2.laneIdx, row: p2.row });

    const maxFrozenRow = Math.max(p1.row, p2.row);
    const tip = second.positions.find((p) => p.sha === "a4")!;
    expect(tip.row).toBeGreaterThan(maxFrozenRow);
  });
});
