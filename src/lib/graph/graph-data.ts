// Server-only data seam: the `@/lib/prisma` import below cannot be bundled into a
// client component (Prisma has no browser build), which is what keeps this module
// server-only — matching the repo convention (no `server-only` npm package).
import { prisma } from "@/lib/prisma";
import { computeAndPersistLayout, LAYOUT_VERSION } from "@/lib/graph/layout";
import type { Position, Edge } from "@/lib/graph/layout";

/**
 * Serializable graph payload that the graph page and the repo viewer load.
 *
 * The shape mirrors the Phase 23 engine's `LayoutResult` ({ positions, edges,
 * laneCount }) so the Phase 24 `useGraphLayout` seam can consume it directly and
 * apply `LAYOUT_SPACING` without re-implementing any layout logic. Every field is
 * a plain JSON value (no Date/BigInt) so it survives the trip through an API response.
 */
/** A branch ref threaded to the renderer for its lane-colored chip (GRAPH-06). */
export interface GraphBranchDTO {
  name: string;
  headSha: string;
  isDefault: boolean;
}

/** A tag ref threaded to the renderer for its shape-distinct chip (GRAPH-07). */
export interface GraphTagDTO {
  name: string;
  targetSha: string;
}

/**
 * Per-commit decoration metadata joined by sha in the client (GRAPH-09/10):
 * author identity for the avatar (`authorLogin` → GitHub avatar, `authorName` →
 * initials fallback) and the raw `CommitClassification.types` JSON string for the
 * inline type badge (parsed client-side via `primaryType`). `types` is `null`
 * when the commit has not been classified yet.
 */
export interface GraphCommitMetaDTO {
  sha: string;
  authorLogin: string | null;
  authorName: string;
  types: string | null;
  /** Raw `CommitClassification.domains` JSON string for the drawer domain badges
   * (DRAWER-03), or null when unclassified. Parsed client-side via
   * `parseClassification`. */
  domains: string | null;
  /** `CommitClassification.explanation` (DRAWER-07), or null. Rendered only when
   * `aiExplanationsEnabled` is on AND this is non-null. */
  explanation: string | null;
  /** Commit subject (first line of the message) for the GRAPH-15 hover tooltip. */
  subject: string;
  /**
   * Grayed message-column description (24-11): the first NON-EMPTY line of the
   * commit body — i.e. the first populated line after the subject line, trimmed.
   * `""` when the message is a single line (no body). Derived from the
   * ALREADY-selected `Commit.message`; adds NO new query or data path
   * (T-24-11-03: same repoId-scoped data the subject already exposes).
   */
  description: string;
  /** Commit date (epoch ms) for the GRAPH-15 relative date + DRAWER-08 tip date. */
  committedAt: number;
}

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
  /** All branch refs (name/headSha/isDefault) for branch chips (GRAPH-06). */
  branches: GraphBranchDTO[];
  /** All tag refs (name/targetSha) for tag chips (GRAPH-07). */
  tags: GraphTagDTO[];
  /** Per-commit author + classification metadata for avatars/badges (GRAPH-09/10). */
  commitMeta: GraphCommitMetaDTO[];
  /**
   * Epoch ms of the repo's last successful sync (SyncState.lastIncrementalAt,
   * falling back to lastFullSyncAt), or `null` if never synced. Feeds the D-04
   * stale-while-revalidate gate in `useGraphSync`; JSON-safe (number, not Date).
   */
  lastSyncedAt: number | null;
  /**
   * The viewer's `UserSettings.enableAiExplanations` flag (DRAWER-07). Gates the
   * drawer's AI-explanation section. Read from the user-scoped settings row (no
   * new data path — same session userId that scoped the repo ownership gate).
   */
  aiExplanationsEnabled: boolean;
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

  // Plan 24-09 lazy backfill (GAP 1): the Phase 23 layout engine is otherwise
  // never invoked in production, so a repo synced before this wire-up (or on its
  // very first graph view, before the after-sync trigger has run) has commits
  // but ZERO CommitLayout rows and would render an empty "0 commits" graph.
  // Behind the ownership gate (repo.id is only knowable when the userId-scoped
  // findFirst matched — T-24-09-01 IDOR mitigation), count the commits vs. the
  // FRESH layout rows (layoutVersion: LAYOUT_VERSION captures BOTH the empty
  // case and the stale-version case in one predicate). When the layout is
  // missing/stale, backfill it once BEFORE the read; a current repo does zero
  // writes per load (T-24-09-02 DoS mitigation). A transient compute error is
  // logged and degrades to the pre-existing empty-graph state — never fails
  // the request.
  const [commitCount, freshLayoutCount] = await Promise.all([
    prisma.commit.count({ where: { repoId: repo.id } }),
    prisma.commitLayout.count({
      where: { repoId: repo.id, layoutVersion: LAYOUT_VERSION },
    }),
  ]);
  if (commitCount > 0 && freshLayoutCount < commitCount) {
    try {
      await computeAndPersistLayout(repo.id);
    } catch (err) {
      console.error("layout backfill error:", err);
    }
  }

  const [layoutRows, parentRows, branchRows, tagRows, classRows, syncState, settings] =
    await Promise.all([
    prisma.commitLayout.findMany({
      where: { repoId: repo.id },
      select: {
        commitSha: true,
        laneIdx: true,
        y: true, // persisted grid row (D-02); x mirrors laneIdx so we omit it
        // author identity rides the existing join for avatars (GRAPH-09);
        // message + committedAt ride it for the GRAPH-15 hover tooltip.
        commit: {
          select: {
            unreachable: true,
            authorLogin: true,
            authorName: true,
            message: true,
            committedAt: true,
          },
        },
      },
    }),
    prisma.commitParent.findMany({
      where: { repoId: repo.id },
      select: { childSha: true, parentSha: true, parentIndex: true },
    }),
    // All branch refs for chips (GRAPH-06); the default-branch head (GRAPH-08
    // leftmost swap) is derived from the `isDefault` row. Same repoId scope — no
    // new data path, no cross-repo read (T-24-03-04).
    prisma.branch.findMany({
      where: { repoId: repo.id },
      select: { name: true, headSha: true, isDefault: true },
    }),
    // Tag refs for shape-distinct chips (GRAPH-07). Same repoId scope.
    prisma.gitTag.findMany({
      where: { repoId: repo.id },
      select: { name: true, targetSha: true },
    }),
    // Classification for inline badges (GRAPH-10) + drawer badges/explanation
    // (DRAWER-03/07). Same repoId scope.
    prisma.commitClassification.findMany({
      where: { repoId: repo.id },
      select: {
        commitSha: true,
        types: true,
        domains: true,
        explanation: true,
      },
    }),
    // Last-sync timestamp for the D-04 staleness gate. Same repoId scope — no
    // new data path (T-24-03-04). Nullable: a never-synced repo yields null.
    prisma.syncState.findUnique({
      where: { repoId: repo.id },
      select: { lastIncrementalAt: true, lastFullSyncAt: true },
    }),
    // Viewer's AI-explanation preference for the drawer's gated section (DRAWER-07).
    // User-scoped (same session userId as the ownership gate) — no new data path.
    prisma.userSettings.findUnique({
      where: { userId },
      select: { enableAiExplanations: true },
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

  // Per-commit decoration metadata (author + classification + tooltip), by sha.
  const classBySha = new Map<
    string,
    { types: string; domains: string; explanation: string | null }
  >();
  for (const c of classRows) classBySha.set(c.commitSha, c);
  const commitMeta: GraphCommitMetaDTO[] = layoutRows.map((r) => {
    const cls = classBySha.get(r.commitSha);
    const lines = (r.commit.message ?? "").split("\n");
    // Description = first non-empty body line (after the subject at index 0),
    // trimmed; "" when the message is a single line or has an empty body.
    const description =
      lines
        .slice(1)
        .map((l) => l.trim())
        .find((l) => l.length > 0) ?? "";
    return {
      sha: r.commitSha,
      authorLogin: r.commit.authorLogin,
      authorName: r.commit.authorName,
      types: cls?.types ?? null,
      domains: cls?.domains ?? null,
      explanation: cls?.explanation ?? null,
      subject: lines[0],
      description,
      committedAt: r.commit.committedAt.getTime(),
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

  const branches: GraphBranchDTO[] = branchRows.map((b) => ({
    name: b.name,
    headSha: b.headSha,
    isDefault: b.isDefault,
  }));
  const tags: GraphTagDTO[] = tagRows.map((t) => ({
    name: t.name,
    targetSha: t.targetSha,
  }));
  const defaultBranchHeadSha =
    branchRows.find((b) => b.isDefault)?.headSha ?? null;

  const lastSyncedAt =
    (syncState?.lastIncrementalAt ?? syncState?.lastFullSyncAt)?.getTime() ??
    null;

  return {
    positions,
    edges,
    laneCount,
    defaultBranchHeadSha,
    branches,
    tags,
    commitMeta,
    lastSyncedAt,
    aiExplanationsEnabled: settings?.enableAiExplanations ?? false,
  };
}
