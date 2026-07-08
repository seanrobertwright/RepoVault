// @vitest-environment node
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from "vitest";
import { prisma } from "@/lib/prisma";
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";

/**
 * Orchestrator integration — seeds commits with mixed kinds (reverts, merges,
 * plain feats), mocks invokePythonAgent + fetchDiffSummary, verifies the full
 * pipeline writes correct rows and AIUsage entries.
 *
 * Uses the live dev.db (fileParallelism:false from Plan 16-02).
 */

// ---------------------------------------------------------------------------
// Mocks. Must be set up before importing classifier.ts (top-level await pattern).
// ---------------------------------------------------------------------------

const invokePythonAgentMock = vi.fn();
const fetchDiffSummaryMock = vi
  .fn()
  .mockResolvedValue({ files: [], truncatedFiles: null });

vi.mock("@/lib/graph/classifier/batch", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/graph/classifier/batch")
  >("@/lib/graph/classifier/batch");
  return {
    ...actual,
    invokePythonAgent: (
      ...args: Parameters<typeof actual.invokePythonAgent>
    ) => invokePythonAgentMock(...args),
  };
});

vi.mock("@/lib/graph/classifier/diff-summary", () => ({
  fetchDiffSummary: (
    ...args: unknown[]
  ) => fetchDiffSummaryMock(...args),
}));

const { runClassifier, CLASSIFYING_VERSION } = await import(
  "@/lib/graph/classifier"
);

// ---------------------------------------------------------------------------
// Test state
// ---------------------------------------------------------------------------

let userId: string;
let repoId: string;

async function seedCommit(
  sha: string,
  message: string,
  committedAt?: Date
): Promise<void> {
  const d = (committedAt ?? new Date("2026-01-01T00:00:00Z")).toISOString();
  await prisma.$executeRawUnsafe(
    `INSERT OR IGNORE INTO "Commit" ` +
      `("sha","repoId","authorName","authorEmail","authoredAt","committerName","committerEmail","committedAt","message","unreachable","firstSeenAt") ` +
      `VALUES ('${sha}','${repoId}','t','t@x','${d}','t','t@x','${d}','${message.replace(/'/g, "''")}',0,CURRENT_TIMESTAMP)`
  );
}

async function seedParent(child: string, parent: string, idx: number) {
  await prisma.$executeRawUnsafe(
    `INSERT OR IGNORE INTO "CommitParent" ("repoId","childSha","parentSha","parentIndex") ` +
      `VALUES ('${repoId}','${child}','${parent}',${idx})`
  );
}

beforeAll(async () => {
  const seed = await seedRepo("orch");
  userId = seed.userId;
  repoId = seed.repoId;
  await prisma.userSettings.create({
    data: {
      userId,
      enableAiExplanations: false,
      aiDailyCapCents: 50_000, // high cap for happy-path tests
    },
  });
}, 30_000);

afterAll(async () => {
  await cleanupUser(userId);
}, 30_000);

beforeEach(async () => {
  // Reset mocks + clear classifications/AIUsage markers.
  invokePythonAgentMock.mockReset();
  // Full reset so a per-test mockImplementation (e.g. the COST-04 bad-diff
  // case) never leaks into a later test; re-establish the happy-path default.
  fetchDiffSummaryMock.mockReset();
  fetchDiffSummaryMock.mockResolvedValue({ files: [], truncatedFiles: null });
  await prisma.commitClassification.deleteMany({
    where: { commit: { repoId } },
  });
  await prisma.aIUsage.deleteMany({
    where: { feature: "classifier" },
  });
  // Clear any lingering single-flight lock (COST-01) between tests.
  await prisma.classifierLock.deleteMany({ where: { repoId } });
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("runClassifier — happy path", () => {
  it("classifies reverts deterministically, LLM-routes feats, merges inherit parents", async () => {
    // Seed: 3 reverts + 2 merges + 5 feats.
    const shas: string[] = [];
    for (let i = 0; i < 3; i++) {
      const s = `rev${String(i).padStart(5, "0")}`;
      await seedCommit(s, `Revert "fix: x${i}"`);
      shas.push(s);
    }
    for (let i = 0; i < 5; i++) {
      const s = `feat${String(i).padStart(4, "0")}`;
      await seedCommit(s, `feat: thing ${i}`);
      shas.push(s);
    }
    // Seed merges with first parents being feats so inheritance produces "feat"
    for (let i = 0; i < 2; i++) {
      const mSha = `mrg${String(i).padStart(5, "0")}`;
      await seedCommit(mSha, `Merge branch topic${i}`);
      // First parent (parentIndex=0) — use one of the feats so it'll be classified in Pass 2
      await seedParent(mSha, `feat000${i}`, 0);
      // Second parent (any existing)
      await seedParent(mSha, `feat0002`, 1);
      shas.push(mSha);
    }

    invokePythonAgentMock.mockImplementation(
      async (inputs: Array<{ sha: string }>, _inc: boolean) => ({
        results: inputs.map((c) => ({
          sha: c.sha,
          type: "feat",
          domains: [],
          explanation: null,
        })),
      })
    );

    const result = await runClassifier({ repoId, userId });

    expect(result.deterministicReverts).toBe(3);
    expect(result.deterministicMerges).toBe(2);
    expect(result.llmBatches).toBe(1);
    expect(result.paused).toBe(false);

    const rows = await prisma.commitClassification.findMany({
      where: { commit: { repoId } },
    });
    expect(rows).toHaveLength(10);
    const classified = rows.filter((r) => r.status === "classified");
    expect(classified).toHaveLength(10);

    const reverts = rows.filter((r) => r.modelUsed === "deterministic-revert");
    expect(reverts).toHaveLength(3);

    const merges = rows.filter((r) => r.modelUsed === "deterministic-merge");
    expect(merges).toHaveLength(2);
    // Merges should have inherited "feat" from the first parent (now classified by LLM)
    for (const m of merges) {
      expect(JSON.parse(m.types)).toEqual(["feat"]);
    }

    const llmRows = rows.filter(
      (r) => r.modelUsed === "claude-haiku-4-5-20251001"
    );
    expect(llmRows).toHaveLength(5);

    // Exactly one AIUsage row for the single batch of 5.
    const usageCount = await prisma.aIUsage.count({
      where: { feature: "classifier" },
    });
    expect(usageCount).toBe(1);

    // invokePythonAgent was called with includeExplanation=false
    expect(invokePythonAgentMock).toHaveBeenCalledTimes(1);
    expect(invokePythonAgentMock.mock.calls[0][1]).toBe(false);
  });
});

describe("runClassifier — COST-01 single-flight lock", () => {
  it("submits the pending set at most once when a sync auto-trigger and a manual classify race the same repo", async () => {
    // Seed 4 plain feats — one LLM batch's worth of pending work.
    for (let i = 0; i < 4; i++) {
      await seedCommit(`sf${String(i).padStart(6, "0")}`, `feat: sf ${i}`);
    }

    invokePythonAgentMock.mockImplementation(
      async (inputs: Array<{ sha: string }>) => {
        // Hold briefly so both concurrent runs overlap in wall-clock time —
        // the loser must have no-opped at lock-acquire time, not merely
        // finished before the winner started.
        await new Promise((r) => setTimeout(r, 50));
        return {
          results: inputs.map((c) => ({
            sha: c.sha,
            type: "feat",
            domains: [],
            explanation: null,
          })),
        };
      }
    );

    // Fire the two racing entry points concurrently on the SAME repo.
    const [a, b] = await Promise.all([
      runClassifier({ repoId, userId }),
      runClassifier({ repoId, userId }),
    ]);

    // The Anthropic submit path fires at most once total across both runs.
    expect(invokePythonAgentMock.mock.calls.length).toBeLessThanOrEqual(1);
    // Exactly one run did the work; the other no-opped on the DB lock.
    const batches = [a.llmBatches, b.llmBatches].sort();
    expect(batches).toEqual([0, 1]);

    // Each of this test's pending commits was classified exactly once by the
    // LLM path (no double-write). Scope to the sf* shas — the shared dev.db
    // retains commits seeded by earlier tests in this file.
    const sfShas = [0, 1, 2, 3].map((i) => `sf${String(i).padStart(6, "0")}`);
    const rows = await prisma.commitClassification.findMany({
      where: { repoId, commitSha: { in: sfShas } },
    });
    expect(rows).toHaveLength(4);
    for (const r of rows) {
      expect(r.modelUsed).toBe("claude-haiku-4-5-20251001");
      expect(r.status).toBe("classified");
    }

    // Lock released in finally — no lingering row, so a third run can proceed.
    const lockRows = await prisma.classifierLock.count({ where: { repoId } });
    expect(lockRows).toBe(0);

    // A subsequent sequential run finds nothing pending and no stale lock.
    const third = await runClassifier({ repoId, userId });
    expect(third.llmBatches).toBe(0);
  });
});

describe("runClassifier — COST-02 missing-SHA re-pend", () => {
  it("re-pends a commit the python response omitted (deletes its classifying row) so the next run re-selects it — not merely backdated", async () => {
    await seedCommit("miss0001", "feat: present");
    await seedCommit("miss0002", "feat: omitted");

    // Python response omits miss0002 from every batch's results.
    invokePythonAgentMock.mockImplementation(
      async (inputs: Array<{ sha: string }>) => ({
        results: inputs
          .filter((c) => c.sha !== "miss0002")
          .map((c) => ({
            sha: c.sha,
            type: "feat",
            domains: [],
            explanation: null,
          })),
      })
    );

    await runClassifier({ repoId, userId });

    // The omitted sha has NO classification row → the pending query
    // (classification IS NULL) re-selects it next run, independent of the
    // 65-min watchdog cutoff. It is NOT left classifying-with-backdate.
    const omitted = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "miss0002" } },
    });
    expect(omitted).toBeNull();

    // The present sha was classified normally.
    const present = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "miss0001" } },
    });
    expect(present?.status).toBe("classified");
  });
});

describe("runClassifier — COST-04(a) diff-fetch isolation", () => {
  it("one failing diff fetch (404) does not abort the run — the batch still submits with an empty-diff fallback", async () => {
    await seedCommit("bd_ok0001", "feat: good diff");
    await seedCommit("bd_bad001", "feat: bad diff");

    // Exactly one diff fetch rejects (404). Before COST-04(a) the diff
    // Promise.all sits OUTSIDE the try, so this one rejection aborts the whole
    // run and strands the batch in `classifying`.
    fetchDiffSummaryMock.mockImplementation(async (sha: string) => {
      if (sha === "bd_bad001") throw new Error("classify diff 404: Not Found");
      return { files: [], truncatedFiles: null };
    });

    let received: string[] = [];
    invokePythonAgentMock.mockImplementation(
      async (inputs: Array<{ sha: string; diffSummary: unknown }>) => {
        received = inputs.map((c) => c.sha);
        return {
          results: inputs.map((c) => ({
            sha: c.sha,
            type: "feat",
            domains: [],
            explanation: null,
          })),
        };
      }
    );

    // Must NOT throw — the bad diff falls back to an empty summary.
    const result = await runClassifier({ repoId, userId });
    expect(result.paused).toBe(false);

    // The failing-diff commit was still submitted to the agent (empty diff).
    expect(received).toEqual(expect.arrayContaining(["bd_ok0001", "bd_bad001"]));

    // Both this test's commits end up classified (batch not stranded).
    const rows = await prisma.commitClassification.findMany({
      where: { repoId, commitSha: { in: ["bd_ok0001", "bd_bad001"] } },
    });
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r.status).toBe("classified");
  });
});

describe("runClassifier — COST-04(b) merges processed oldest-first", () => {
  it("a merge-of-merge inherits its first-parent merge's real type (not the chore fallback)", async () => {
    // Chain: mm_base01 (feat, LLM) <- M1 (merge) <- M2 (merge-of-merge).
    await seedCommit("mm_base01", "feat: base", new Date("2026-01-01T00:00:00Z"));
    await seedCommit("mm_sp0001", "feat: sp1", new Date("2026-01-01T00:00:00Z"));
    await seedCommit("mm_sp0002", "feat: sp2", new Date("2026-01-01T00:00:00Z"));
    // M1 — the OLDER merge; first parent is the LLM-classified feat.
    await seedCommit("mm_mrg001", "Merge branch one", new Date("2026-02-01T00:00:00Z"));
    await seedParent("mm_mrg001", "mm_base01", 0);
    await seedParent("mm_mrg001", "mm_sp0001", 1);
    // M2 — the NEWER merge-of-merge; first parent is M1 (a merge).
    await seedCommit("mm_mrg002", "Merge branch two", new Date("2026-03-01T00:00:00Z"));
    await seedParent("mm_mrg002", "mm_mrg001", 0);
    await seedParent("mm_mrg002", "mm_sp0002", 1);

    invokePythonAgentMock.mockImplementation(
      async (inputs: Array<{ sha: string }>) => ({
        results: inputs.map((c) => ({
          sha: c.sha,
          type: "feat",
          domains: [],
          explanation: null,
        })),
      })
    );

    await runClassifier({ repoId, userId });

    const m1 = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "mm_mrg001" } },
    });
    const m2 = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "mm_mrg002" } },
    });
    // M1 inherits its feat first-parent.
    expect(m1?.modelUsed).toBe("deterministic-merge");
    expect(JSON.parse(m1!.types)).toEqual(["feat"]);
    // The crux: M2's first parent is the merge M1. Only oldest-first ordering
    // classifies M1 BEFORE M2, so M2 inherits M1's real "feat". Newest-first
    // (the bug) would read an unclassified M1 and fall back to "chore".
    expect(m2?.modelUsed).toBe("deterministic-merge");
    expect(JSON.parse(m2!.types)).toEqual(["feat"]);
  });
});

describe("runClassifier — cap blocked", () => {
  it("returns paused without calling the python agent when daily cap is already reached", async () => {
    // Seed 3 feats
    for (let i = 0; i < 3; i++) {
      await seedCommit(`cap${String(i).padStart(5, "0")}`, `feat: x${i}`);
    }

    // Lower cap to basically zero
    await prisma.userSettings.update({
      where: { userId },
      data: { aiDailyCapCents: 1 },
    });

    invokePythonAgentMock.mockResolvedValue({ results: [] });

    const result = await runClassifier({ repoId, userId });
    expect(result.paused).toBe(true);
    expect(result.reason).toBe("daily-cap-reached");
    expect(invokePythonAgentMock).not.toHaveBeenCalled();

    // Restore cap for next test
    await prisma.userSettings.update({
      where: { userId },
      data: { aiDailyCapCents: 50_000 },
    });
  });
});

describe("runClassifier — CLASSIFYING_VERSION staleness", () => {
  it("re-queries commits whose classifyingVersion < CLASSIFYING_VERSION", async () => {
    await seedCommit("stale0001", "feat: stale");
    // Write a classification with classifyingVersion=0 (less than CLASSIFYING_VERSION=1)
    await prisma.commitClassification.create({
      data: {
        repoId,
        commitSha: "stale0001",
        types: JSON.stringify(["chore"]),
        domains: "[]",
        modelUsed: "claude-haiku-4-5-20251001",
        classifyingVersion: 0,
        status: "classified",
      },
    });

    invokePythonAgentMock.mockImplementation(
      async (inputs: Array<{ sha: string }>) => ({
        results: inputs.map((c) => ({
          sha: c.sha,
          type: "fix",
          domains: [],
          explanation: null,
        })),
      })
    );

    const result = await runClassifier({ repoId, userId });
    expect(result.llmBatches).toBeGreaterThanOrEqual(1);

    const row = await prisma.commitClassification.findUnique({
      where: { repoId_commitSha: { repoId, commitSha: "stale0001" } },
    });
    expect(row?.classifyingVersion).toBe(CLASSIFYING_VERSION);
    expect(JSON.parse(row!.types)).toEqual(["fix"]);
  });
});
