/**
 * CommitLayout persistence adapter (LAYOUT-08, D-01/D-02/D-03/D-04).
 *
 * This is the ONLY file under src/lib/graph/layout/ allowed to import Prisma
 * (Pitfall 7) — it is the seam between the pure, framework-free engine and the
 * durable CommitLayout table. It is on the plan-01 ESLint no-restricted-imports
 * ignore list and is excluded from the no-framework.test.ts assertion.
 *
 * computeAndPersistLayout(repoId):
 *   1. buildLayoutInput  — read repo-scoped Commit/CommitParent/Branch/GitTag
 *      rows and shape them into the engine's LayoutInput DTO (unreachable is
 *      READ from Commit, never re-derived — D-04).
 *   2. readFrozenPositions — read existing CommitLayout rows and partition into
 *      FRESH-reachable (layoutVersion === LAYOUT_VERSION AND commit reachable →
 *      frozen) vs STALE (layoutVersion < LAYOUT_VERSION → recompute). Lanes of
 *      now-unreachable commits are NOT frozen, so they are reusable for new
 *      commits (D-01, D-04).
 *   3. layout(input, frozen) — the pure engine keeps every frozen commit's
 *      laneIdx/row byte-identical and appends new tips above the max frozen row
 *      (lock-and-append, success criterion 5).
 *   4. Upsert every result Position into CommitLayout with x = laneIdx, y = row,
 *      laneIdx = laneIdx, stamping LAYOUT_VERSION EXPLICITLY (never relying on
 *      the schema @default(1) — mirrors deterministic.ts writeClassification,
 *      D-03). Writes go through raw INSERT ... ON CONFLICT DO UPDATE via
 *      $executeRawUnsafe (libsql rejects Prisma's bulk skip-duplicates flag,
 *      project fact 16-02), 500 rows per chunked interactive $transaction.
 *
 * Every query is scoped by repoId (ASVS V4 / FOUND-07 composite PK) — no
 * cross-repo read or write is possible.
 */
import { prisma } from "@/lib/prisma";
import { layout } from "./engine";
import { LAYOUT_VERSION } from "./version";
import type { LayoutInput, LayoutCommit } from "./types";

const BATCH = 500;

/** Escape a string for raw SQL — we control all input but SHAs/names are quoted defensively. */
function sqlQuote(s: string): string {
  return "'" + s.replace(/'/g, "''") + "'";
}

/**
 * Read the repo's commits, parent edges, and refs and shape them into the
 * engine's LayoutInput DTO. Every read is scoped by repoId. `unreachable` is
 * carried straight from Commit.unreachable (D-04) — never re-derived here.
 */
export async function buildLayoutInput(repoId: string): Promise<LayoutInput> {
  const [commits, parents, branches, tags] = await Promise.all([
    prisma.commit.findMany({
      where: { repoId },
      select: { sha: true, committedAt: true, unreachable: true },
    }),
    prisma.commitParent.findMany({
      where: { repoId },
      select: { childSha: true, parentSha: true, parentIndex: true },
    }),
    prisma.branch.findMany({
      where: { repoId },
      select: { name: true, headSha: true, isDefault: true },
    }),
    prisma.gitTag.findMany({
      where: { repoId },
      select: { name: true, targetSha: true },
    }),
  ]);

  // Group parent SHAs per child, ordered ascending by parentIndex (index 0 = first parent / trunk).
  const parentsByChild = new Map<string, { parentSha: string; parentIndex: number }[]>();
  for (const p of parents) {
    const arr = parentsByChild.get(p.childSha);
    if (arr) arr.push(p);
    else parentsByChild.set(p.childSha, [p]);
  }

  const layoutCommits: LayoutCommit[] = commits.map((c) => {
    const rows = parentsByChild.get(c.sha) ?? [];
    const parentShas = [...rows]
      .sort((a, b) => a.parentIndex - b.parentIndex)
      .map((r) => r.parentSha);
    return {
      sha: c.sha,
      committerDate: c.committedAt.getTime(),
      parentShas,
      unreachable: c.unreachable,
    };
  });

  return {
    commits: layoutCommits,
    refs: {
      branches: branches.map((b) => ({
        name: b.name,
        headSha: b.headSha,
        isDefault: b.isDefault,
      })),
      tags: tags.map((t) => ({ name: t.name, targetSha: t.targetSha })),
    },
  };
}

/**
 * Read existing CommitLayout rows for the repo and build the frozen constraint
 * map for the engine. A row is FRESH-reachable — and therefore frozen — only
 * when its layoutVersion === LAYOUT_VERSION AND its commit is still reachable
 * (Commit.unreachable === false). Rows with layoutVersion < LAYOUT_VERSION are
 * stale (D-03) and rows for now-unreachable commits are dropped so their lanes
 * become reusable (D-01, D-04); neither is added to the frozen map.
 */
export async function readFrozenPositions(
  repoId: string
): Promise<Map<string, { laneIdx: number; row: number }>> {
  const rows = await prisma.commitLayout.findMany({
    where: { repoId },
    select: {
      commitSha: true,
      x: true,
      y: true,
      laneIdx: true,
      layoutVersion: true,
      commit: { select: { unreachable: true } },
    },
  });

  const frozen = new Map<string, { laneIdx: number; row: number }>();
  for (const r of rows) {
    const fresh = r.layoutVersion === LAYOUT_VERSION; // stale = layoutVersion < LAYOUT_VERSION
    const reachable = r.commit.unreachable === false;
    if (fresh && reachable) {
      frozen.set(r.commitSha, { laneIdx: r.laneIdx, row: r.y });
    }
  }
  return frozen;
}

interface LayoutRow {
  repoId: string;
  commitSha: string;
  x: number;
  y: number;
  laneIdx: number;
  layoutVersion: number;
}

/**
 * Build a chunked upsert: INSERT ... ON CONFLICT(repoId,commitSha) DO UPDATE
 * (SQLite/libsql). Raw SQL is used instead of the Prisma bulk-insert helper
 * because the libsql adapter rejects its skip-flag (project fact 16-02).
 */
function buildLayoutUpsert(rows: LayoutRow[]): string {
  const values = rows
    .map(
      (r) =>
        "(" +
        [
          sqlQuote(r.repoId),
          sqlQuote(r.commitSha),
          String(r.x),
          String(r.y),
          String(r.laneIdx),
          String(r.layoutVersion),
        ].join(",") +
        ")"
    )
    .join(",");
  return (
    'INSERT INTO "CommitLayout" ("repoId","commitSha","x","y","laneIdx","layoutVersion") VALUES ' +
    values +
    ' ON CONFLICT("repoId","commitSha") DO UPDATE SET ' +
    '"x"=excluded."x","y"=excluded."y","laneIdx"=excluded."laneIdx","layoutVersion"=excluded."layoutVersion"'
  );
}

/**
 * Compute the deterministic layout for a repo and persist it to CommitLayout,
 * preserving every fresh-reachable position byte-for-byte (lock-and-append).
 * Returns a small summary: rows written and the lane count.
 */
export async function computeAndPersistLayout(
  repoId: string
): Promise<{ written: number; laneCount: number }> {
  const input = await buildLayoutInput(repoId);
  const frozen = await readFrozenPositions(repoId);
  const result = layout(input, frozen);

  const rows: LayoutRow[] = result.positions.map((p) => ({
    repoId,
    commitSha: p.sha,
    // Grid integers only — x mirrors the lane column (D-02). Phase 24 multiplies
    // by LAYOUT_SPACING downstream; we persist raw ints.
    x: p.laneIdx,
    y: p.row,
    laneIdx: p.laneIdx,
    // Stamp the version EXPLICITLY on every row (never rely on @default(1)) so a
    // LAYOUT_VERSION bump forces exactly one clean full recompute (D-03).
    layoutVersion: LAYOUT_VERSION,
  }));

  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(buildLayoutUpsert(chunk));
    });
  }

  return { written: rows.length, laneCount: result.laneCount };
}
