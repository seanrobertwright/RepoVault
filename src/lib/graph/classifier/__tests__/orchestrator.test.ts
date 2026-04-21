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
    `INSERT OR IGNORE INTO "CommitParent" ("childSha","parentSha","parentIndex") ` +
      `VALUES ('${child}','${parent}',${idx})`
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
  fetchDiffSummaryMock.mockClear();
  await prisma.commitClassification.deleteMany({
    where: { commit: { repoId } },
  });
  await prisma.aIUsage.deleteMany({
    where: { feature: "classifier" },
  });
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
      where: { commitSha: "stale0001" },
    });
    expect(row?.classifyingVersion).toBe(CLASSIFYING_VERSION);
    expect(JSON.parse(row!.types)).toEqual(["fix"]);
  });
});
