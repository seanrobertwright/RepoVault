// Deterministic topological sort for the GitGowen layout engine (LAYOUT-03).
// Keep this file framework-free (no Prisma, no React, no Pixi imports) — it is
// under the plan-01 ESLint no-restricted-imports guard and the no-framework test.
//
// Kahn's algorithm over the commit DAG walked newest → oldest: a child is emitted
// before its in-set parents so it can later "reserve" its parents' lanes (plan 03).
// The ready set (commits whose in-set children are all emitted) is ordered by
// (committerDate DESC, sha ASC). committerDate is ONLY a tiebreak — sorting by date
// alone is NOT a topological order (rebases, cherry-picks and clock skew reorder
// dates), so a naive date sort can place a child before/after a parent inconsistently.
import type { LayoutCommit } from "./types";
import { LayoutCycleError } from "./types";

/**
 * Return every input commit exactly once in a valid topological order: each child
 * precedes its in-set parents. The ready-set tiebreak is (committerDate DESC,
 * sha ASC), giving byte-identical output for a given input set.
 *
 * - A parent SHA absent from the input set is treated as a boundary/root and
 *   skipped (windowed 2000-commit slices have out-of-window parents; not an error).
 * - Throws {@link LayoutCycleError} when the emitted count !== input count
 *   (a cycle, or a subset whose ready set drains before all commits emit).
 * - Iterative (array-as-queue), never recursive, so a 2000-commit chain does not
 *   overflow the stack.
 */
export function topoSort(commits: LayoutCommit[]): LayoutCommit[] {
  const bySha = new Map<string, LayoutCommit>(commits.map((c) => [c.sha, c]));

  // remainingChildren[sha] = number of in-set children that still reference `sha`
  // and have not yet been emitted (the indegree for this reverse walk).
  const remainingChildren = new Map<string, number>();
  for (const c of commits) remainingChildren.set(c.sha, 0);
  for (const c of commits) {
    for (const p of c.parentShas) {
      if (bySha.has(p)) {
        remainingChildren.set(p, remainingChildren.get(p)! + 1);
      }
    }
  }

  // Deterministic ready-set ordering: committerDate DESC, then sha ASC.
  const cmp = (a: LayoutCommit, b: LayoutCommit): number =>
    b.committerDate - a.committerDate || (a.sha < b.sha ? -1 : 1);

  // ready = tips (no unemitted in-set children).
  const ready = commits.filter((c) => remainingChildren.get(c.sha) === 0);

  const out: LayoutCommit[] = [];
  while (ready.length) {
    // Re-sort the (small) ready set each step so newly-freed parents slot into
    // deterministic position. A binary heap is an optional optimization, not
    // required for correctness at the 2000-commit window.
    ready.sort(cmp);
    const c = ready.shift()!;
    out.push(c);
    for (const p of c.parentShas) {
      if (!bySha.has(p)) continue; // out-of-set parent = boundary/root, skip.
      const n = remainingChildren.get(p)! - 1;
      remainingChildren.set(p, n);
      if (n === 0) ready.push(bySha.get(p)!);
    }
  }

  // Cycle guard: git DAGs are acyclic, but corrupt fixtures / boundary slices are
  // not guaranteed to be. If the ready set drained early, some commits never emitted.
  if (out.length !== commits.length) {
    throw new LayoutCycleError(
      `layout topo-sort: cycle or unreachable subset (${out.length}/${commits.length})`
    );
  }

  return out;
}
