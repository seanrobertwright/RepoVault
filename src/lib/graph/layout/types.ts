// Shared layout-engine DTOs for Phase 23 (GitGowen layout engine).
// Keep this file framework-free (no Prisma, no React, no Pixi imports).
// Downstream plans (23-02 topo-sort, 23-03 engine, 23-04 persist) import from here.

export interface LayoutCommit {
  sha: string;
  committerDate: number; // epoch ms; caller converts committedAt → number for stable compare
  parentShas: string[]; // ordered by parentIndex; [0] = first parent (trunk)
  unreachable: boolean; // from Commit.unreachable (reachability.ts) — D-04
}

export interface LayoutInput {
  commits: LayoutCommit[];
  refs: {
    branches: { name: string; headSha: string; isDefault: boolean }[];
    tags: { name: string; targetSha: string }[];
  };
}

export interface Position {
  sha: string;
  laneIdx: number; // integer grid column, never pixels — D-02
  row: number; // integer grid row, never pixels — D-02
  unreachable: boolean; // carried per D-04 so Phase 24 can filter without re-layout
}

export interface Edge {
  childSha: string;
  parentSha: string;
  parentIndex: number;
  fromLane: number;
  toLane: number;
}

export interface LayoutResult {
  positions: Position[]; // sorted by (row, laneIdx)
  edges: Edge[]; // sorted by (childSha, parentIndex)
  laneCount: number; // max laneIdx + 1
}

/**
 * Thrown by the topo-sort cycle guard (plan 02) when the input DTO set is not a
 * DAG (corrupt fixture, or a subset that cannot be fully emitted). Git histories
 * are acyclic, but fixtures and boundary slices are not guaranteed to be.
 * Follows the SyncAlreadyInFlightError convention in src/lib/graph/types.ts.
 */
export class LayoutCycleError extends Error {
  constructor(message = "layout topo-sort: cycle or unreachable subset") {
    super(message);
    this.name = "LayoutCycleError";
  }
}
