// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { topoSort } from "@/lib/graph/layout/topo-sort";
import { LayoutCycleError } from "@/lib/graph/layout/types";
import type { LayoutCommit } from "@/lib/graph/layout/types";

/**
 * Unit tests for the deterministic topo-sort (LAYOUT-03). Pure Node — loads the
 * plan-01 fixtures via readFileSync/join and builds inline LayoutCommit sets for
 * the merge/tiebreak/boundary/cycle/long-chain edge cases.
 */

const FX = join(process.cwd(), "src", "__tests__", "fixtures", "layout");

type Fixture = { name: string; commits: LayoutCommit[] };

function loadFixture(name: string): Fixture {
  return JSON.parse(readFileSync(join(FX, `${name}.json`), "utf8")) as Fixture;
}

function indexOfSha(out: LayoutCommit[], sha: string): number {
  return out.findIndex((c) => c.sha === sha);
}

describe("topoSort — LAYOUT-03 deterministic topological sort", () => {
  it("(1) linear.json: every commit appears exactly once, each child before its parent", () => {
    const { commits } = loadFixture("linear");
    const out = topoSort(commits);

    // Exactly once, same multiset.
    expect(out).toHaveLength(commits.length);
    const shas = out.map((c) => c.sha).sort();
    expect(shas).toEqual(commits.map((c) => c.sha).sort());
    expect(new Set(shas).size).toBe(commits.length);

    // Topological: for every in-set parent edge, child precedes parent.
    const bySha = new Map(commits.map((c) => [c.sha, c]));
    for (const c of commits) {
      for (const p of c.parentShas) {
        if (!bySha.has(p)) continue;
        expect(indexOfSha(out, c.sha)).toBeLessThan(indexOfSha(out, p));
      }
    }
  });

  it("(2) Pitfall 1 lock: a child whose committerDate is OLDER than its parent still precedes the parent", () => {
    // parent `old-parent` has the NEWEST date; child `child` is topologically its
    // descendant but has an OLDER committerDate (rebase/clock-skew scenario).
    const commits: LayoutCommit[] = [
      { sha: "old-parent", committerDate: 2000, parentShas: [], unreachable: false },
      { sha: "mid", committerDate: 1500, parentShas: ["old-parent"], unreachable: false },
      // child references two parents; second parent `new-parent` is newer than child.
      { sha: "new-parent", committerDate: 1800, parentShas: ["old-parent"], unreachable: false },
      { sha: "child", committerDate: 1000, parentShas: ["mid", "new-parent"], unreachable: false },
    ];
    const out = topoSort(commits);

    // Topological validity, NOT date order: child before BOTH parents even though
    // both parents have newer committerDates than the child.
    expect(indexOfSha(out, "child")).toBeLessThan(indexOfSha(out, "mid"));
    expect(indexOfSha(out, "child")).toBeLessThan(indexOfSha(out, "new-parent"));
    expect(indexOfSha(out, "child")).toBeLessThan(indexOfSha(out, "old-parent"));

    // If this were a naive committerDate-DESC sort, old-parent (2000) would be first.
    expect(out[0]!.sha).not.toBe("old-parent");
    expect(out[0]!.sha).toBe("child");
  });

  it("(3) sha-ASC tiebreak: two ready commits sharing a committerDate emit smaller-sha first", () => {
    // `aaa` and `bbb` are both tips (no in-set children) with the SAME date.
    const commits: LayoutCommit[] = [
      { sha: "root", committerDate: 100, parentShas: [], unreachable: false },
      { sha: "bbb", committerDate: 500, parentShas: ["root"], unreachable: false },
      { sha: "aaa", committerDate: 500, parentShas: ["root"], unreachable: false },
    ];
    const out = topoSort(commits);
    // Both tips ready at once, same date → lexicographically smaller sha first.
    expect(indexOfSha(out, "aaa")).toBeLessThan(indexOfSha(out, "bbb"));
    expect(out[0]!.sha).toBe("aaa");
  });

  it("(4) boundary tolerance: a parent SHA not in the input set is skipped, not thrown", () => {
    const commits: LayoutCommit[] = [
      // `out-of-window` is NOT in the set — a windowed 2000-commit slice boundary.
      { sha: "c1", committerDate: 300, parentShas: ["out-of-window"], unreachable: false },
      { sha: "c2", committerDate: 400, parentShas: ["c1"], unreachable: false },
    ];
    expect(() => topoSort(commits)).not.toThrow();
    const out = topoSort(commits);
    expect(out).toHaveLength(2);
    expect(indexOfSha(out, "c1")).toBeGreaterThanOrEqual(0);
    expect(indexOfSha(out, "c2")).toBeLessThan(indexOfSha(out, "c1"));
  });

  it("(5) cycle guard: mutually-referencing commits throw LayoutCycleError", () => {
    // a<->b each list the other as a parent → neither is ever a tip, ready set empty.
    const commits: LayoutCommit[] = [
      { sha: "a", committerDate: 100, parentShas: ["b"], unreachable: false },
      { sha: "b", committerDate: 200, parentShas: ["a"], unreachable: false },
    ];
    expect(() => topoSort(commits)).toThrow(LayoutCycleError);
  });

  it("(6) iterative safety: a 2000-commit chain completes without a RangeError", () => {
    const N = 2000;
    const commits: LayoutCommit[] = [];
    for (let i = 0; i < N; i++) {
      const sha = `c${String(i).padStart(5, "0")}`;
      const parentShas = i === 0 ? [] : [`c${String(i - 1).padStart(5, "0")}`];
      commits.push({ sha, committerDate: 1_700_000_000_000 + i * 1000, parentShas, unreachable: false });
    }
    let out: LayoutCommit[] = [];
    expect(() => {
      out = topoSort(commits);
    }).not.toThrow();
    expect(out).toHaveLength(N);
    // Newest tip (highest date) emits first; the root (no children) emits last.
    expect(out[0]!.sha).toBe(`c${String(N - 1).padStart(5, "0")}`);
    expect(out[N - 1]!.sha).toBe("c00000");
  });

  it("octopus.json: a 3-parent merge emits before all its parents (child-before-parent)", () => {
    const { commits } = loadFixture("octopus");
    const out = topoSort(commits);
    expect(out).toHaveLength(commits.length);
    const bySha = new Map(commits.map((c) => [c.sha, c]));
    for (const c of commits) {
      for (const p of c.parentShas) {
        if (!bySha.has(p)) continue;
        expect(indexOfSha(out, c.sha)).toBeLessThan(indexOfSha(out, p));
      }
    }
    // The 3-parent octopus merge is the newest tip → emitted first.
    expect(out[0]!.sha).toBe("oct");
  });
});
