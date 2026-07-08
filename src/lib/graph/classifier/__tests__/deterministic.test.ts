// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";
import {
  isRevert,
  isMerge,
  labelDeterministic,
} from "@/lib/graph/classifier/deterministic";
import { CLASSIFYING_VERSION } from "@/lib/graph/classifier";

/**
 * Deterministic classifier tests — reverts, merges, and first-parent inheritance.
 * Uses live dev.db (pattern from Plan 16-02).
 */

let userId: string;
let repoId: string;

async function seedCommit(sha: string, message: string): Promise<void> {
  await prisma.$executeRawUnsafe(
    `INSERT OR IGNORE INTO "Commit" ` +
      `("sha","repoId","authorName","authorEmail","authoredAt","committerName","committerEmail","committedAt","message","unreachable","firstSeenAt") ` +
      `VALUES ('${sha}','${repoId}','t','t@x','2026-01-01T00:00:00.000Z','t','t@x','2026-01-01T00:00:00.000Z','${message.replace(/'/g, "''")}',0,CURRENT_TIMESTAMP)`
  );
}

async function seedParent(childSha: string, parentSha: string, idx: number): Promise<void> {
  await prisma.$executeRawUnsafe(
    `INSERT OR IGNORE INTO "CommitParent" ("repoId","childSha","parentSha","parentIndex") ` +
      `VALUES ('${repoId}','${childSha}','${parentSha}',${idx})`
  );
}

beforeAll(async () => {
  const seed = await seedRepo("det");
  userId = seed.userId;
  repoId = seed.repoId;
}, 30_000);

afterAll(async () => {
  await cleanupUser(userId);
}, 30_000);

beforeEach(async () => {
  // Clear classifications between tests (but keep commits for merge parent refs).
  await prisma.commitClassification.deleteMany({
    where: { commit: { repoId } },
  });
});

describe("isRevert", () => {
  it("matches 'Revert ' prefix exactly (case-sensitive)", () => {
    expect(isRevert({ message: 'Revert "fix: typo"' })).toBe(true);
    expect(isRevert({ message: "Revert: x" })).toBe(true);
  });

  it("does NOT match lowercase revert", () => {
    expect(isRevert({ message: "revert: typo" })).toBe(false);
    expect(isRevert({ message: "feat: revert button" })).toBe(false);
  });
});

describe("isMerge", () => {
  it("returns true when commit has >= 2 parents", async () => {
    await seedCommit("merge001", "Merge branch x");
    await seedCommit("paren001", "p1");
    await seedCommit("paren002", "p2");
    await seedParent("merge001", "paren001", 0);
    await seedParent("merge001", "paren002", 1);
    expect(await isMerge(repoId, "merge001")).toBe(true);
  });

  it("returns false when commit has 1 parent", async () => {
    await seedCommit("linear01", "feat: x");
    await seedCommit("linpar01", "p");
    await seedParent("linear01", "linpar01", 0);
    expect(await isMerge(repoId, "linear01")).toBe(false);
  });
});

describe("labelDeterministic", () => {
  it("writes revert row with modelUsed='deterministic-revert'", async () => {
    await seedCommit("revert01", 'Revert "feat: x"');
    const result = await labelDeterministic(repoId, {
      sha: "revert01",
      message: 'Revert "feat: x"',
    });
    expect(result).toBe(true);
    const row = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "revert01" } },
    });
    expect(row?.modelUsed).toBe("deterministic-revert");
    expect(row?.status).toBe("classified");
    expect(JSON.parse(row!.types)).toEqual(["revert"]);
  });

  it("merge with unclassified first-parent writes type='chore' modelUsed='deterministic-merge'", async () => {
    await seedCommit("mcommit1", "Merge pull request #1");
    await seedCommit("mp1par01", "feat: a");
    await seedCommit("mp1par02", "feat: b");
    await seedParent("mcommit1", "mp1par01", 0);
    await seedParent("mcommit1", "mp1par02", 1);
    const result = await labelDeterministic(repoId, {
      sha: "mcommit1",
      message: "Merge pull request #1",
    });
    expect(result).toBe(true);
    const row = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "mcommit1" } },
    });
    expect(row?.modelUsed).toBe("deterministic-merge");
    expect(JSON.parse(row!.types)).toEqual(["chore"]);
  });

  it("merge with classified first-parent inherits parent type", async () => {
    await seedCommit("mcommit2", "Merge branch y");
    await seedCommit("mp2par01", "feat: x");
    await seedCommit("mp2par02", "feat: y");
    await seedParent("mcommit2", "mp2par01", 0);
    await seedParent("mcommit2", "mp2par02", 1);
    // Seed classification for the first parent
    await prisma.commitClassification.create({
      data: {
        repoId,
        commitSha: "mp2par01",
        types: JSON.stringify(["feat"]),
        domains: "[]",
        modelUsed: "claude-haiku-4-5-20251001",
        status: "classified",
      },
    });
    await labelDeterministic(repoId, { sha: "mcommit2", message: "Merge branch y" });
    const row = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "mcommit2" } },
    });
    expect(row?.modelUsed).toBe("deterministic-merge");
    expect(JSON.parse(row!.types)).toEqual(["feat"]);
  });

  it("returns false for non-revert non-merge commits (no row written)", async () => {
    await seedCommit("plain001", "feat: normal");
    await seedCommit("plainp01", "prev");
    await seedParent("plain001", "plainp01", 0);
    const result = await labelDeterministic(repoId, {
      sha: "plain001",
      message: "feat: normal",
    });
    expect(result).toBe(false);
    const row = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "plain001" } },
    });
    expect(row).toBeNull();
  });
});

describe("classifyingVersion (COST-03)", () => {
  it("stamps classifyingVersion=CLASSIFYING_VERSION on the create path (revert)", async () => {
    await seedCommit("cv_rev01", 'Revert "feat: x"');
    await labelDeterministic(repoId, { sha: "cv_rev01", message: 'Revert "feat: x"' });
    const row = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "cv_rev01" } },
    });
    expect(row?.classifyingVersion).toBe(CLASSIFYING_VERSION);
  });

  it("stamps classifyingVersion on the UPDATE path so a stale row converges (revert re-classified)", async () => {
    await seedCommit("cv_rev02", 'Revert "fix: y"');
    // Pre-existing STALE row at version 0 — as if written before a
    // CLASSIFYING_VERSION bump. Without COST-03, the deterministic upsert's
    // `update` branch never touches classifyingVersion, so the row stays at 0
    // and the pending query (classifyingVersion < CLASSIFYING_VERSION)
    // re-selects this revert forever (never converges).
    await prisma.commitClassification.create({
      data: {
        repoId,
        commitSha: "cv_rev02",
        types: JSON.stringify(["chore"]),
        domains: "[]",
        modelUsed: "old",
        classifyingVersion: 0,
        status: "classified",
      },
    });
    await labelDeterministic(repoId, { sha: "cv_rev02", message: 'Revert "fix: y"' });
    const row = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "cv_rev02" } },
    });
    expect(row?.classifyingVersion).toBe(CLASSIFYING_VERSION);
    // Convergence: the row is no longer strictly below the current version, so
    // the deterministic write is not re-pended on the next run.
    expect(row!.classifyingVersion < CLASSIFYING_VERSION).toBe(false);
  });

  it("stamps classifyingVersion on the UPDATE path for merges too", async () => {
    await seedCommit("cv_mrg01", "Merge branch stale");
    await seedCommit("cv_mp101", "feat: a");
    await seedCommit("cv_mp102", "feat: b");
    await seedParent("cv_mrg01", "cv_mp101", 0);
    await seedParent("cv_mrg01", "cv_mp102", 1);
    await prisma.commitClassification.create({
      data: {
        repoId,
        commitSha: "cv_mrg01",
        types: JSON.stringify(["chore"]),
        domains: "[]",
        modelUsed: "old",
        classifyingVersion: 0,
        status: "classified",
      },
    });
    await labelDeterministic(repoId, { sha: "cv_mrg01", message: "Merge branch stale" });
    const row = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "cv_mrg01" } },
    });
    expect(row?.classifyingVersion).toBe(CLASSIFYING_VERSION);
  });
});
