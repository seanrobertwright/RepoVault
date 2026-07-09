// Active-lanes packer for the GitGowen layout engine (LAYOUT-01/04/05/06/07).
// Keep this file framework-free (no Prisma, no React, no Pixi imports) — it is
// under the plan-01 ESLint no-restricted-imports guard AND the no-framework test.
// The persist.ts adapter is the only layout file allowed to import Prisma; this
// engine imports ONLY the plan-01/02 leaves below.
//
// Algorithm (pvigier active-branches packer, adapted for first-parent trunk +
// lowest-index-free lane reuse — [CITED: pvigier.github.io commit-graph-drawing]):
//   A. topoSort the commits newest → oldest so a child reserves its parents'
//      lanes before those parents are placed.
//   B. Split the DAG into weakly-connected components (union-find over in-set
//      parent edges) and give each component a DISJOINT lane range so orphan
//      histories render as separate bands (LAYOUT-07, Open-Question-3 offset).
//   C. Per component, walk its slice of the topo order and pack lanes: the first
//      parent continues the child's lane (trunk, LAYOUT-04); extra merge parents
//      each claim the lowest free lane (octopus, LAYOUT-06); a lane whose branch
//      closed is freed for reuse (LAYOUT-05).
//   D. Assign root-anchored rows (oldest reachable = lowest row) so appends are
//      stable; an optional frozen map pins existing commits and appends new rows
//      above the max frozen row (D-01, plan-04 lock-and-append seam).
//   E. Emit plain sorted arrays (never Set/Map) so output is byte-identical run
//      to run (LAYOUT-02). Coordinates are raw grid integers — spacing is NEVER
//      applied here (D-02); Phase 24 multiplies by LAYOUT_SPACING downstream.
import type { LayoutCommit, LayoutInput, LayoutResult, Position, Edge } from "./types";
import { topoSort } from "./topo-sort";
// LAYOUT_VERSION / LAYOUT_SPACING are imported so the barrel and downstream
// callers have a single stable module surface; the engine emits raw grid ints
// and intentionally does NOT multiply coordinates by LAYOUT_SPACING (D-02).
import { LAYOUT_VERSION } from "./version";
import { LAYOUT_SPACING } from "./spacing";

// Silence "declared but never read" for the two re-exported-intent constants:
// they are part of the module's public dependency surface (see note above) but
// the packer never applies spacing (D-02) and does not stamp the version (that
// is persist.ts's job in plan 04).
void LAYOUT_VERSION;
void LAYOUT_SPACING;

// Sentinel marking a local lane slot that is pre-reserved for a frozen commit
// (D-01 lock-and-append): allocLane must never hand a reserved slot to an
// unfrozen commit. A Symbol can never collide with a real sha string, so the
// `lanes[i] === c.sha` reservation checks stay correct and the frozen-empty
// path (which never seeds RESERVED) is byte-identical to before.
const RESERVED: unique symbol = Symbol("reserved-frozen-lane");
type LaneSlot = string | null | typeof RESERVED;

/**
 * Return the lowest-index free lane (value `null`) in `lanes`, or append a new
 * lane and return its index. Lowest-index-free reuse is the determinism rule
 * (Pattern 3): lanes are only reused-when-null or appended, never shifted, so a
 * given input always yields the same lane assignment.
 *
 * When `isReserved` is supplied (frozen-aware path only), any local lane whose
 * ABSOLUTE index is reserved by the frozen map is skipped — a fresh lane is
 * appended past the reserved band instead. `isReserved` is undefined on the
 * frozen-empty path, so this reduces to the original `indexOf(null)` behavior
 * exactly (guaranteed no-op for the committed snapshot). Termination holds: the
 * reserved set is finite, so the append loop always reaches a non-reserved lane.
 */
function allocLane(
  lanes: LaneSlot[],
  isReserved?: (localIdx: number) => boolean
): number {
  for (let i = 0; i < lanes.length; i++) {
    if (lanes[i] === null && (!isReserved || !isReserved(i))) return i;
  }
  let i = lanes.length;
  while (isReserved && isReserved(i)) {
    lanes.push(RESERVED);
    i++;
  }
  lanes.push(null);
  return lanes.length - 1;
}

/** Deterministic ordering: committerDate DESC, then sha ASC (matches topo-sort). */
function cmpNewestFirst(a: LayoutCommit, b: LayoutCommit): number {
  return b.committerDate - a.committerDate || (a.sha < b.sha ? -1 : 1);
}

/**
 * Compute a deterministic, framework-free graph layout for a set of commits.
 *
 * @param input  commits + refs (only `input.commits` drives the packer).
 * @param frozen optional map of sha → { laneIdx, row } for already-persisted
 *   commits. Frozen commits keep their exact laneIdx and row; new commits are
 *   assigned rows continuing above the maximum frozen row (append-stable, D-01).
 *   Frozen-empty / undefined is the first-layout case.
 * @returns { positions, edges, laneCount } — positions sorted by (row, laneIdx),
 *   edges sorted by (childSha, parentIndex), laneCount = max laneIdx + 1.
 */
export function layout(
  input: LayoutInput,
  frozen?: Map<string, { laneIdx: number; row: number }>
): LayoutResult {
  const commits = input.commits;
  if (commits.length === 0) {
    return { positions: [], edges: [], laneCount: 0 };
  }

  // Step A — topological order, newest → oldest (child precedes its in-set parents).
  const order = topoSort(commits);
  const bySha = new Map<string, LayoutCommit>(commits.map((c) => [c.sha, c]));

  // Step B — weakly-connected components via iterative (non-recursive) union-find
  // over in-set parent edges (Pitfall 6: no recursion). Union by min index keeps
  // the representative deterministic.
  const idxOf = new Map<string, number>();
  commits.forEach((c, i) => idxOf.set(c.sha, i));
  const uf = commits.map((_, i) => i);
  const find = (x: number): number => {
    let root = x;
    while (uf[root] !== root) root = uf[root];
    // Iterative path compression.
    let cur = x;
    while (uf[cur] !== root) {
      const next = uf[cur];
      uf[cur] = root;
      cur = next;
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) uf[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  for (const c of commits) {
    for (const p of c.parentShas) {
      const pi = idxOf.get(p);
      if (pi !== undefined) union(idxOf.get(c.sha)!, pi);
    }
  }

  // Group commits by component root; find each component's tip (newest member).
  const componentTip = new Map<number, LayoutCommit>();
  for (const c of commits) {
    const root = find(idxOf.get(c.sha)!);
    const tip = componentTip.get(root);
    if (!tip || cmpNewestFirst(c, tip) < 0) componentTip.set(root, c);
  }
  // Order components deterministically by their tip (committerDate DESC, sha ASC).
  const componentRoots = [...componentTip.keys()].sort((ra, rb) =>
    cmpNewestFirst(componentTip.get(ra)!, componentTip.get(rb)!)
  );

  // Step C — pack lanes per component. computedLane holds each commit's packer
  // lane; rawEdges holds edges with computed from/to lanes (remapped at output
  // time only when a frozen constraint overrides a lane).
  const computedLane = new Map<string, number>();
  const rawEdges: Edge[] = [];
  let laneBase = 0; // disjoint lane-range offset for the current component.

  // Frozen-aware packing (D-01, closes 23-VERIFICATION Truth 5 / CR-01). The
  // reserved-lane set is derived ONLY from the `frozen` map — never from
  // input.commits — so lanes vacated by now-unreachable commits (already dropped
  // from `frozen` by persist.ts readFrozenPositions) stay reusable for new
  // commits (D-01 reclaim). Everything below is gated on `frozenActive`, so the
  // frozen-empty / undefined path is a strict no-op (committed snapshot stable).
  const frozenActive = frozen !== undefined && frozen.size > 0;
  const reservedLanes: Set<number> = new Set();
  if (frozenActive) for (const v of frozen!.values()) reservedLanes.add(v.laneIdx);

  for (const root of componentRoots) {
    // This component's slice of the global topo order (preserves topo order).
    const slice = order.filter((c) => find(idxOf.get(c.sha)!) === root);
    const lanes: LaneSlot[] = []; // local column → sha reserved for it.

    // Pre-reserve this component's frozen lanes so allocLane can never hand a
    // frozen lane to an unfrozen commit. Reservation is keyed on the absolute
    // frozen laneIdx translated into this component's local window (laneBase).
    if (frozenActive) {
      for (const c of slice) {
        const f = frozen!.get(c.sha);
        if (f === undefined) continue;
        const local = f.laneIdx - laneBase;
        if (local < 0) continue; // frozen lane belongs to an earlier band.
        while (lanes.length <= local) lanes.push(null);
        lanes[local] = RESERVED;
      }
    }
    const isReserved = frozenActive
      ? (localIdx: number): boolean => reservedLanes.has(laneBase + localIdx)
      : undefined;

    for (const c of slice) {
      const cFrozen = frozenActive ? frozen!.get(c.sha) : undefined;
      // (1) Find c's lane. Keep the lowest lane reserved for c; free the rest
      //     (their incoming edges were already recorded at the child step, so
      //     freeing here just closes merged-in branches for reuse — LAYOUT-05).
      let myLane = -1;
      if (cFrozen !== undefined) {
        // FORCE FROZEN PLACEMENT: a frozen commit keeps its exact laneIdx so
        // its unfrozen children's first-parent edges route correctly. Free any
        // stray reservations a child left on a DIFFERENT lane.
        const localTarget = cFrozen.laneIdx - laneBase;
        for (let i = 0; i < lanes.length; i++) {
          if (lanes[i] === c.sha && i !== localTarget) lanes[i] = null;
        }
        if (localTarget >= 0) {
          while (lanes.length <= localTarget) lanes.push(null);
          myLane = localTarget;
        }
      } else {
        for (let i = 0; i < lanes.length; i++) {
          if (lanes[i] === c.sha) {
            if (myLane === -1) myLane = i;
            else lanes[i] = null;
          }
        }
        // FIRST-PARENT-FROZEN CONTINUATION: an unfrozen commit whose first
        // parent is frozen continues that parent's frozen lane so the trunk
        // stays straight across the frozen boundary (fromLane === toLane).
        // Only when the parent's lane is still reserved-and-unclaimed (the
        // frozen parent is the current top of its lane); otherwise a second
        // divergent child would stack into the same lane, so fall through to
        // reserved-aware allocation.
        if (myLane === -1 && frozenActive && c.parentShas.length >= 1) {
          const fp = frozen!.get(c.parentShas[0]);
          if (fp !== undefined) {
            const local = fp.laneIdx - laneBase;
            if (local >= 0 && local < lanes.length && lanes[local] === RESERVED) {
              myLane = local;
            }
          }
        }
      }
      if (myLane === -1) myLane = allocLane(lanes, isReserved); // tip / branch head / orphan root.

      const absLane = laneBase + myLane;
      computedLane.set(c.sha, absLane);

      // (2)+(3) Parent handling. Roots are the only zero-parent case; every
      // non-root has parentShas[0] (assert >= 1 before indexing — never index
      // past the array). The merge loop runs index 1..N-1 so octopus parents are
      // never dropped (LAYOUT-06).
      if (c.parentShas.length >= 1) {
        // First-parent continuation (LAYOUT-04): the trunk stays in c's lane.
        const p0 = c.parentShas[0];
        rawEdges.push({
          childSha: c.sha,
          parentSha: p0,
          parentIndex: 0,
          fromLane: absLane,
          toLane: absLane,
        });
        // Reserve c's lane for the in-set first parent; if the first parent is a
        // boundary (out-of-window) SHA, the trunk exits here — free the lane.
        lanes[myLane] = bySha.has(p0) ? p0 : null;

        // Merge parents (LAYOUT-06): each extra parent claims its own lane.
        for (let pi = 1; pi < c.parentShas.length; pi++) {
          const pp = c.parentShas[pi];
          const pLane = allocLane(lanes, isReserved);
          rawEdges.push({
            childSha: c.sha,
            parentSha: pp,
            parentIndex: pi,
            fromLane: absLane,
            toLane: laneBase + pLane,
          });
          lanes[pLane] = bySha.has(pp) ? pp : null;
        }
      } else {
        // Root: the trunk terminates at this commit — free the lane for reuse.
        lanes[myLane] = null;
      }
    }

    // Reserve this component's whole column span; the next component starts above
    // it so bands never share a lane index (LAYOUT-07, lane-range offset).
    laneBase += lanes.length;
  }

  // Step D — root-anchored rows. Walk oldest → oldest+1 (reverse of the newest-
  // first topo order) so the oldest reachable commit gets the lowest row and new
  // tips extend at the high end (append-stable, Pitfall 2). Frozen commits keep
  // their exact row; new commits continue above the maximum frozen row (D-01).
  let maxFrozenRow = -1;
  if (frozen) for (const v of frozen.values()) if (v.row > maxFrozenRow) maxFrozenRow = v.row;
  const rowOf = new Map<string, number>();
  let nextRow = maxFrozenRow + 1;
  for (let i = order.length - 1; i >= 0; i--) {
    const sha = order[i].sha;
    const f = frozen?.get(sha);
    rowOf.set(sha, f ? f.row : nextRow++);
  }

  // Final lane authority: frozen commits keep their exact laneIdx; everyone else
  // keeps the packer's computed lane.
  const laneOf = new Map<string, number>();
  for (const c of commits) {
    const f = frozen?.get(c.sha);
    laneOf.set(c.sha, f ? f.laneIdx : computedLane.get(c.sha)!);
  }

  // Step E — deterministic output: plain arrays, explicit sorts, no Set/Map.
  const positions: Position[] = commits.map((c) => ({
    sha: c.sha,
    laneIdx: laneOf.get(c.sha)!,
    row: rowOf.get(c.sha)!,
    unreachable: c.unreachable, // carried straight from input (D-04).
  }));
  positions.sort((a, b) => a.row - b.row || a.laneIdx - b.laneIdx);

  // Remap edge lanes from the final lane authority (identity when unfrozen, so
  // the committed snapshot is unaffected). Boundary parents keep their computed
  // toLane since they have no position of their own.
  const edges: Edge[] = rawEdges.map((e) => ({
    childSha: e.childSha,
    parentSha: e.parentSha,
    parentIndex: e.parentIndex,
    fromLane: laneOf.get(e.childSha)!,
    toLane: laneOf.has(e.parentSha) ? laneOf.get(e.parentSha)! : e.toLane,
  }));
  edges.sort(
    (a, b) => (a.childSha < b.childSha ? -1 : a.childSha > b.childSha ? 1 : 0) ||
      a.parentIndex - b.parentIndex
  );

  const laneCount = positions.reduce((mx, p) => Math.max(mx, p.laneIdx), -1) + 1;

  return { positions, edges, laneCount };
}
