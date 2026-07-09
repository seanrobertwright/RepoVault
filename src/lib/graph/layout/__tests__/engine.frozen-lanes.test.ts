// @vitest-environment node
import { describe, it, expect } from "vitest";
import { layout } from "@/lib/graph/layout";
import type { LayoutInput } from "@/lib/graph/layout";

/**
 * Frozen-lane regression suite (LAYOUT-04/08, D-01 — closes 23-VERIFICATION.md
 * Truth 5 / 23-REVIEW.md CR-01). Reproduces the verifier's exact scenario: an
 * active branch pinned to a LOWER lane index than the trunk on a prior run, then
 * a trunk append whose only parent is a frozen commit. Before the fix the append
 * collided into the frozen branch's lane (lane 0) instead of continuing its
 * frozen parent's lane (lane 1). No new snapshot artifact — pure invariant asserts.
 */

const D0 = 1_700_000_000_000;
const step = (n: number): number => D0 + n * 60_000;

/** Freeze ALL positions of a layout result into a frozen constraint map
 *  (mirrors persist.ts readFrozenPositions freezing every fresh-reachable row). */
function freezeAll(
  result: ReturnType<typeof layout>
): Map<string, { laneIdx: number; row: number }> {
  const frozen = new Map<string, { laneIdx: number; row: number }>();
  for (const p of result.positions) {
    frozen.set(p.sha, { laneIdx: p.laneIdx, row: p.row });
  }
  return frozen;
}

/** No two positions may share a (laneIdx, row) grid cell. */
function assertNoCellCollision(result: ReturnType<typeof layout>): void {
  const seen = new Set<string>();
  for (const p of result.positions) {
    const key = `${p.laneIdx}:${p.row}`;
    expect(seen.has(key)).toBe(false);
    seen.add(key);
  }
}

describe("frozen-lane collision avoidance + continuation (LAYOUT-04/08, D-01)", () => {
  // Case A base: trunk c1<-c2<-c3, feature s1 off c2 dated NEWER than c3 so the
  // first layout hands s1 a LOWER lane than c3 (the collision setup).
  const caseABase: LayoutInput = {
    commits: [
      { sha: "c1", committerDate: step(0), parentShas: [], unreachable: false },
      { sha: "c2", committerDate: step(1), parentShas: ["c1"], unreachable: false },
      { sha: "c3", committerDate: step(2), parentShas: ["c2"], unreachable: false },
      { sha: "s1", committerDate: step(3), parentShas: ["c2"], unreachable: false },
    ],
    refs: {
      branches: [
        { name: "main", headSha: "c3", isDefault: true },
        { name: "feature", headSha: "s1", isDefault: false },
      ],
      tags: [],
    },
  };

  it("Case A: appended trunk commit continues its frozen parent's lane, never the frozen branch's lane", () => {
    const first = layout(caseABase);
    const s1First = first.positions.find((p) => p.sha === "s1")!;
    const c3First = first.positions.find((p) => p.sha === "c3")!;

    // Precondition: the collision setup is actually exercised (s1 in a lower lane).
    expect(s1First.laneIdx).toBeLessThan(c3First.laneIdx);

    const frozen = freezeAll(first);
    const appended: LayoutInput = {
      commits: [
        ...caseABase.commits,
        { sha: "t4", committerDate: step(4), parentShas: ["c3"], unreachable: false },
      ],
      refs: {
        branches: [
          { name: "main", headSha: "t4", isDefault: true },
          { name: "feature", headSha: "s1", isDefault: false },
        ],
        tags: [],
      },
    };
    const second = layout(appended, frozen);

    // (1) Every frozen commit keeps byte-identical laneIdx AND row.
    for (const sha of ["c1", "c2", "c3", "s1"]) {
      const before = first.positions.find((p) => p.sha === sha)!;
      const after = second.positions.find((p) => p.sha === sha)!;
      expect(after.laneIdx).toBe(before.laneIdx);
      expect(after.row).toBe(before.row);
    }

    const t4 = second.positions.find((p) => p.sha === "t4")!;
    // (2) t4 continues c3's frozen lane...
    expect(t4.laneIdx).toBe(c3First.laneIdx);
    // (3) ...and NEVER collides into the frozen branch's lane.
    expect(t4.laneIdx).not.toBe(s1First.laneIdx);
    // (4) No width inflation from over-reservation.
    expect(second.laneCount).toBe(2);
    // (5) First-parent trunk edge is straight across the frozen boundary.
    const trunkEdge = second.edges.find(
      (e) => e.childSha === "t4" && e.parentIndex === 0
    )!;
    expect(trunkEdge.fromLane).toBe(c3First.laneIdx);
    expect(trunkEdge.toLane).toBe(c3First.laneIdx);
    // (6) The new tip appends above the max frozen row.
    const maxFrozenRow = Math.max(...[...frozen.values()].map((v) => v.row));
    expect(t4.row).toBeGreaterThan(maxFrozenRow);
    // (7) General collision invariant.
    assertNoCellCollision(second);
  });

  it("Case B: an unfrozen commit whose first parent is frozen continues the frozen tip's lane (linear)", () => {
    const base: LayoutInput = {
      commits: [
        { sha: "c1", committerDate: step(0), parentShas: [], unreachable: false },
        { sha: "c2", committerDate: step(1), parentShas: ["c1"], unreachable: false },
        { sha: "c3", committerDate: step(2), parentShas: ["c2"], unreachable: false },
      ],
      refs: { branches: [{ name: "main", headSha: "c3", isDefault: true }], tags: [] },
    };
    const first = layout(base);
    const c3First = first.positions.find((p) => p.sha === "c3")!;
    const frozen = freezeAll(first);

    const appended: LayoutInput = {
      commits: [
        ...base.commits,
        { sha: "c4", committerDate: step(3), parentShas: ["c3"], unreachable: false },
      ],
      refs: { branches: [{ name: "main", headSha: "c4", isDefault: true }], tags: [] },
    };
    const second = layout(appended, frozen);

    const c4 = second.positions.find((p) => p.sha === "c4")!;
    expect(c4.laneIdx).toBe(c3First.laneIdx); // continues the frozen tip's lane.

    const trunkEdge = second.edges.find(
      (e) => e.childSha === "c4" && e.parentIndex === 0
    )!;
    expect(trunkEdge.fromLane).toBe(c3First.laneIdx);
    expect(trunkEdge.toLane).toBe(c3First.laneIdx);

    const maxFrozenRow = Math.max(...[...frozen.values()].map((v) => v.row));
    expect(c4.row).toBeGreaterThan(maxFrozenRow);

    for (const sha of ["c1", "c2", "c3"]) {
      const before = first.positions.find((p) => p.sha === sha)!;
      const after = second.positions.find((p) => p.sha === sha)!;
      expect(after.laneIdx).toBe(before.laneIdx);
      expect(after.row).toBe(before.row);
    }
    assertNoCellCollision(second);
  });

  it("Case C: determinism holds under the frozen constraint", () => {
    const first = layout(caseABase);
    const frozen = freezeAll(first);
    const appended: LayoutInput = {
      commits: [
        ...caseABase.commits,
        { sha: "t4", committerDate: step(4), parentShas: ["c3"], unreachable: false },
      ],
      refs: {
        branches: [
          { name: "main", headSha: "t4", isDefault: true },
          { name: "feature", headSha: "s1", isDefault: false },
        ],
        tags: [],
      },
    };
    expect(layout(appended, frozen)).toEqual(layout(appended, frozen));
  });

  it("Case D: an empty frozen map is a strict no-op (equals no frozen argument)", () => {
    expect(layout(caseABase)).toEqual(layout(caseABase, new Map()));
  });
});
