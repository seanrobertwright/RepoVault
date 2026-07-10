// Server-only data seam: the `@/lib/prisma` import below cannot be bundled into a
// client component (Prisma has no browser build), which is what keeps this module
// server-only — matching the repo convention (no `server-only` npm package).
import { prisma } from "@/lib/prisma";
import type { Position, Edge } from "@/lib/graph/layout";

/**
 * Serializable graph payload handed from the RSC route to the client island.
 *
 * The shape mirrors the Phase 23 engine's `LayoutResult` ({ positions, edges,
 * laneCount }) so the Phase 24 `useGraphLayout` seam can consume it directly and
 * apply `LAYOUT_SPACING` without re-implementing any layout logic. Every field is
 * a plain JSON value (no Date/BigInt) so it crosses the RSC → client boundary.
 */
export interface GraphDataDTO {
  positions: Position[];
  edges: Edge[];
  laneCount: number;
  /**
   * Head sha of the repo's default branch, or `null` if none is marked default.
   * The renderer maps this commit's lane to the leftmost display column (GRAPH-08)
   * — Phase 23 does NOT pin the default branch to lane 0. Read from the same
   * repoId-scoped query, so it adds no new data-fetch path (T-24-03-04).
   */
  defaultBranchHeadSha: string | null;
}

/**
 * Ownership-scoped graph data seam (T-24-01 / T-24-02).
 *
 * `owner`/`name` are UNTRUSTED path params. The repo is resolved with the
 * session `userId` on the WHERE clause, so a crafted or non-existent owner/name
 * yields `null` — the route then renders not-found/redirect and NEVER falls
 * through to another user's commits. Every subsequent read is scoped by the
 * resolved `repoId`, which itself only exists when ownership matched.
 *
 * This module is framework-free of Pixi/React (server data seam only) and is
 * marked "server-only" so it can never be bundled into a client component.
 */
export async function loadGraphData(
  owner: string,
  name: string,
  userId: string
): Promise<GraphDataDTO | null> {
  // Ownership gate: the ONLY entry point. No repoId is knowable without a match.
  const repo = await prisma.repo.findFirst({
    where: { fullName: `${owner}/${name}`, userId },
    select: { id: true },
  });
  if (!repo) return null;

  const [layoutRows, parentRows, defaultBranch] = await Promise.all([
    prisma.commitLayout.findMany({
      where: { repoId: repo.id },
      select: {
        commitSha: true,
        laneIdx: true,
        y: true, // persisted grid row (D-02); x mirrors laneIdx so we omit it
        commit: { select: { unreachable: true } },
      },
    }),
    prisma.commitParent.findMany({
      where: { repoId: repo.id },
      select: { childSha: true, parentSha: true, parentIndex: true },
    }),
    // Default-branch head sha for the GRAPH-08 leftmost-lane swap. Same repoId
    // scope — no new data path, no cross-repo read (T-24-03-04).
    prisma.branch.findFirst({
      where: { repoId: repo.id, isDefault: true },
      select: { headSha: true },
    }),
  ]);

  // Build the position list + a sha → laneIdx map for edge lane resolution.
  const laneBySha = new Map<string, number>();
  const positions: Position[] = layoutRows.map((r) => {
    laneBySha.set(r.commitSha, r.laneIdx);
    return {
      sha: r.commitSha,
      laneIdx: r.laneIdx,
      row: r.y,
      unreachable: r.commit.unreachable,
    };
  });

  // Resolve each parent edge's endpoints by joining shas through the lane map.
  // An edge whose child or parent was not laid out (boundary slice) is omitted,
  // never thrown — later plans filter unreachable rows without a re-layout.
  const edges: Edge[] = [];
  for (const p of parentRows) {
    const fromLane = laneBySha.get(p.childSha);
    const toLane = laneBySha.get(p.parentSha);
    if (fromLane === undefined || toLane === undefined) continue;
    edges.push({
      childSha: p.childSha,
      parentSha: p.parentSha,
      parentIndex: p.parentIndex,
      fromLane,
      toLane,
    });
  }

  const laneCount = positions.reduce((max, p) => Math.max(max, p.laneIdx + 1), 0);

  return {
    positions,
    edges,
    laneCount,
    defaultBranchHeadSha: defaultBranch?.headSha ?? null,
  };
}
