// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";
import { persistCommits } from "@/lib/graph/sync/persist";
import type { GitHubCommit } from "@/lib/graph/types";

/**
 * FOUND-07 — fork-after-upstream retention.
 *
 * The load-bearing proof for the composite (repoId, sha) Commit PK. It drives
 * the REAL persistCommits (raw INSERT OR IGNORE) against the live dev.db with
 * two throwaway repos whose histories overlap:
 *
 *   upstream: shared_x <- shared_y <- up_only
 *   fork:     shared_x <- shared_y <- fork_only   (shared_x/shared_y identical shas)
 *
 * Before FOUND-07 the fork's shared_x/shared_y were silently dropped because
 * `sha` was a global @id and INSERT OR IGNORE no-op'd the "duplicate" shas.
 * With (repoId, sha) they are distinct rows, so BOTH repos keep their full set
 * — and classification/layout keyed by (repoId, commitSha) stays per-repo.
 *
 * The sync/orchestrator.test.ts suite mocks @/lib/prisma + persist wholesale, so
 * it cannot exercise the real INSERT OR IGNORE — this DB-level round-trip lives
 * here (same pattern as reachability.test.ts's "live-DB round-trip" note).
 */

function fakeCommit(sha: string, parents: string[] = []): GitHubCommit {
  return {
    sha,
    commit: {
      author: { name: "A", email: "a@x", date: "2026-01-01T00:00:00Z" },
      committer: { name: "A", email: "a@x", date: "2026-01-01T00:00:00Z" },
      message: `msg ${sha}`,
    },
    author: null,
    committer: null,
    parents: parents.map((p) => ({ sha: p })),
  };
}

let upstreamUserId: string;
let upstreamRepoId: string;
let upstreamJobId: string;
let forkUserId: string;
let forkRepoId: string;
let forkJobId: string;

beforeAll(async () => {
  const up = await seedRepo("upstream");
  upstreamUserId = up.userId;
  upstreamRepoId = up.repoId;
  const fork = await seedRepo("fork");
  forkUserId = fork.userId;
  forkRepoId = fork.repoId;
  // persistCommits updates SyncJob.progress per batch, so each repo needs a
  // real job row to increment.
  const upJob = await prisma.syncJob.create({
    data: { repoId: upstreamRepoId, kind: "full", status: "running" },
  });
  upstreamJobId = upJob.id;
  const forkJob = await prisma.syncJob.create({
    data: { repoId: forkRepoId, kind: "full", status: "running" },
  });
  forkJobId = forkJob.id;
}, 30_000);

afterAll(async () => {
  await cleanupUser(upstreamUserId);
  await cleanupUser(forkUserId);
}, 30_000);

describe("fork-after-upstream retention (FOUND-07)", () => {
  it("retains BOTH repos' full commit sets when the fork shares history with an already-synced upstream", async () => {
    // 1. Upstream synced first.
    const upstreamPersisted = await persistCommits({
      repoId: upstreamRepoId,
      commits: [
        fakeCommit("shared_x"),
        fakeCommit("shared_y", ["shared_x"]),
        fakeCommit("up_only", ["shared_y"]),
      ],
      jobId: upstreamJobId,
    });
    expect(upstreamPersisted).toBe(3);

    // 2. Fork synced AFTER upstream — shares shared_x/shared_y, adds fork_only.
    const forkPersisted = await persistCommits({
      repoId: forkRepoId,
      commits: [
        fakeCommit("shared_x"),
        fakeCommit("shared_y", ["shared_x"]),
        fakeCommit("fork_only", ["shared_y"]),
      ],
      jobId: forkJobId,
    });
    expect(forkPersisted).toBe(3);

    // 3. Both repos keep their FULL commit set — the fork's shared_x/shared_y
    // are NOT dropped as duplicates (the pre-FOUND-07 silent-drop bug).
    const upCount = await prisma.commit.count({
      where: { repoId: upstreamRepoId },
    });
    const forkCount = await prisma.commit.count({
      where: { repoId: forkRepoId },
    });
    expect(upCount).toBe(3);
    expect(forkCount).toBe(3);

    // 4. The fork owns its own (repoId, shared_x) row, distinct from upstream's.
    const forkShared = await prisma.commit.findUnique({
      where: { repoId_sha: { repoId: forkRepoId, sha: "shared_x" } },
    });
    expect(forkShared).not.toBeNull();
    expect(forkShared!.repoId).toBe(forkRepoId);

    // 5. CommitParent edges are retained per repo (shared_y -> shared_x lives in
    // BOTH repos under their own repoId thanks to (repoId, childSha, parentSha)).
    const upEdges = await prisma.commitParent.count({
      where: { repoId: upstreamRepoId },
    });
    const forkEdges = await prisma.commitParent.count({
      where: { repoId: forkRepoId },
    });
    expect(upEdges).toBe(2);
    expect(forkEdges).toBe(2);
  });

  it("persists a fork whose oldest fetched commit references an out-of-window parent, dropping that boundary edge", async () => {
    // window: b_top -> b_mid -> b_bottom, and b_bottom -> b_boundary, where
    // b_boundary is a real parent OUTSIDE the fetched window (a shallow/fork
    // slice). Before the fix, INSERT OR IGNORE on the b_bottom->b_boundary edge
    // FK-failed (no b_boundary Commit row) and aborted the whole sync.
    const persisted = await persistCommits({
      repoId: forkRepoId,
      commits: [
        fakeCommit("b_top", ["b_mid"]),
        fakeCommit("b_mid", ["b_bottom"]),
        fakeCommit("b_bottom", ["b_boundary"]),
      ],
      jobId: forkJobId,
    });
    expect(persisted).toBe(3);

    // All three fetched commits are stored.
    for (const sha of ["b_top", "b_mid", "b_bottom"]) {
      const row = await prisma.commit.findUnique({
        where: { repoId_sha: { repoId: forkRepoId, sha } },
      });
      expect(row, `commit ${sha} should be persisted`).not.toBeNull();
    }
    // The boundary parent itself was never fetched, so it has no Commit row.
    const boundary = await prisma.commit.findUnique({
      where: { repoId_sha: { repoId: forkRepoId, sha: "b_boundary" } },
    });
    expect(boundary).toBeNull();

    // In-window edges are kept; the boundary edge is dropped (lossless — the
    // graph layer already omits edges with a missing endpoint).
    const edges = await prisma.commitParent.findMany({
      where: { repoId: forkRepoId, childSha: { in: ["b_top", "b_mid", "b_bottom"] } },
    });
    const edgeKeys = edges.map((e) => `${e.childSha}->${e.parentSha}`);
    expect(edgeKeys).toContain("b_top->b_mid");
    expect(edgeKeys).toContain("b_mid->b_bottom");
    expect(edgeKeys).not.toContain("b_bottom->b_boundary");
  });

  it("keeps classification INDEPENDENT per repo for a shared sha", async () => {
    // Classify shared_x in the upstream ONLY.
    await prisma.commitClassification.create({
      data: {
        repoId: upstreamRepoId,
        commitSha: "shared_x",
        types: JSON.stringify(["feat"]),
        domains: "[]",
        modelUsed: "test",
        status: "classified",
      },
    });

    const upstreamClass = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId: upstreamRepoId, commitSha: "shared_x" } },
    });
    const forkClass = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId: forkRepoId, commitSha: "shared_x" } },
    });

    // Upstream's classification does NOT satisfy the fork's shared_x — the fork's
    // row space is independent, so the fork's shared_x is still unclassified and
    // would be picked up by the fork's own pending query.
    expect(upstreamClass).not.toBeNull();
    expect(JSON.parse(upstreamClass!.types)).toEqual(["feat"]);
    expect(forkClass).toBeNull();
  });
});
