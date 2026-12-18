/**
 * Classifier orchestrator — Plan 17-02.
 *
 * runClassifier(repoId, userId) processes pending commits for a repo:
 *   Pass 0. Watchdog reset (Pitfall 4 — serialize vs new writes)
 *   Pass 1. Reverts → deterministic-revert
 *   Pass 2. LLM batches of 20 (cap-checked before each batch, shared p-queue)
 *   Pass 3. Merges → deterministic-merge (first-parent now classified in Pass 2)
 *
 * Pending query: Commit rows where unreachable=false AND
 *   (no CommitClassification OR classifyingVersion < CLASSIFYING_VERSION).
 *
 * Bump `CLASSIFYING_VERSION` to force a full re-classify on next run.
 *
 * Shared-queue invariant: enqueues each batch via `queue.add(...)` from
 * ./classifier/github-queue; does NOT create a new PQueue.
 */
import { prisma } from "@/lib/prisma";
import { queue } from "@/lib/graph/classifier/github-queue";
import { logUsage } from "@/lib/ai/usage-tracker";
import { chunkCommits, invokePythonAgent } from "./classifier/batch";
import {
  isRevert,
  isMerge,
  labelDeterministic,
} from "./classifier/deterministic";
import { fetchDiffSummary } from "./classifier/diff-summary";
import { resetStuckClassifications } from "./classifier/watchdog";
import {
  acquireClassifierLock,
  releaseClassifierLock,
} from "./classifier/lock";
import { checkCap } from "./classifier/cap";
import { CLASSIFYING_VERSION } from "./classifier/version";
import type {
  CommitInput,
  ClassifyResult,
  DiffSummary,
} from "./classifier/types";

// Re-exported from the leaf module (./classifier/version) to break the
// classifier <-> deterministic import cycle (COST-03, Pitfall 5). Bump the
// constant there to force a full re-classify on the next run.
export { CLASSIFYING_VERSION };

const PINNED_MODEL = "claude-haiku-4-5-20251001";

// Conservative token estimates used for AIUsage logging when the Python
// endpoint does not return precise usage figures (current impl doesn't).
// Keep aligned with Research §Pricing Calibration.
const TOKENS_PER_COMMIT_INPUT = 250;
const PROMPT_OVERHEAD_INPUT = 800;
const TOKENS_PER_COMMIT_OUTPUT_LABELS = 40;
const TOKENS_PER_COMMIT_OUTPUT_EXPLAIN = 120;

export interface RunClassifierArgs {
  repoId: string;
  userId: string;
}

export interface RunClassifierResult {
  processed: number;
  deterministicReverts: number;
  deterministicMerges: number;
  llmBatches: number;
  paused: boolean;
  reason?: string;
  resumesAt?: Date;
}

interface PendingCommit {
  sha: string;
  message: string;
}

export async function runClassifier(
  args: RunClassifierArgs
): Promise<RunClassifierResult> {
  const { repoId, userId } = args;

  // COST-01: single-flight lock. The sync auto-trigger (sync/index.ts) and a
  // manual POST /api/classify/repo/[owner]/[name] can race the same repo; the
  // second caller must no-op so we never double-submit the pending set (~2x
  // Anthropic spend). DB-backed so it holds across process/worker and restart.
  const locked = await acquireClassifierLock({ repoId });
  if (!locked) {
    return {
      processed: 0,
      deterministicReverts: 0,
      deterministicMerges: 0,
      llmBatches: 0,
      paused: false,
      reason: "already-running",
    };
  }

  try {
  // Pass 0: watchdog — delete this repo's stuck rows so retry re-queries them.
  await resetStuckClassifications(repoId);

  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const includeExplanation = settings?.enableAiExplanations ?? false;
  const capCents = settings?.aiDailyCapCents ?? 500;

  const repo = await prisma.repo.findUnique({
    where: { id: repoId },
    select: { fullName: true },
  });
  if (!repo) throw new Error(`runClassifier: repo ${repoId} not found`);
  const [owner, name] = repo.fullName.split("/");

  const pending: PendingCommit[] = await prisma.commit.findMany({
    where: {
      repoId,
      unreachable: false,
      OR: [
        { classification: { is: null } },
        { classification: { classifyingVersion: { lt: CLASSIFYING_VERSION } } },
      ],
    },
    select: { sha: true, message: true },
    orderBy: { committedAt: "desc" },
  });

  let deterministicReverts = 0;
  let deterministicMerges = 0;
  let llmBatches = 0;

  // Pass 1: reverts.
  const nonRevert: PendingCommit[] = [];
  for (const c of pending) {
    if (isRevert(c)) {
      await labelDeterministic(repoId, c);
      deterministicReverts++;
    } else {
      nonRevert.push(c);
    }
  }

  // Partition merges vs LLM-bound. LLM first, merges last for first-parent
  // inheritance (Research Pitfall 5).
  const llmBound: PendingCommit[] = [];
  const merges: PendingCommit[] = [];
  for (const c of nonRevert) {
    if (await isMerge(repoId, c.sha)) merges.push(c);
    else llmBound.push(c);
  }

  // Pass 2: LLM batches.
  const batches = chunkCommits(llmBound, 20);
  for (const batch of batches) {
    const cap = await checkCap(capCents, includeExplanation);
    if (cap.blocked) {
      return {
        processed:
          deterministicReverts + deterministicMerges + llmBatches * 20,
        deterministicReverts,
        deterministicMerges,
        llmBatches,
        paused: true,
        reason: "daily-cap-reached",
        resumesAt: cap.resumesAt,
      };
    }

    // Mark batch as classifying (fresh classifiedAt for watchdog).
    await prisma.$transaction(
      batch.map((c) =>
        prisma.commitClassification.upsert({
          where: { repoId_commitSha: { repoId, commitSha: c.sha } },
          create: {
            repoId,
            commitSha: c.sha,
            types: "[]",
            domains: "[]",
            modelUsed: PINNED_MODEL,
            status: "classifying",
          },
          update: { status: "classifying", classifiedAt: new Date() },
        })
      )
    );

    try {
      // COST-04(a): fetch diff summaries INSIDE the try, with a per-commit
      // fallback. Previously this Promise.all sat OUTSIDE the try, so a single
      // 404/403 diff rejected the whole run and stranded the batch in
      // `classifying`. Each diff now falls back to an empty summary on failure
      // (`.catch`), so one bad diff can't abort the batch — the rest submit.
      const inputs: CommitInput[] = await Promise.all(
        batch.map((c) =>
          fetchDiffSummary(c.sha, { owner, name }, userId)
            .catch((diffErr) => {
              console.error(
                `classifier: diff fetch failed for ${c.sha}, using empty summary:`,
                diffErr
              );
              return { files: [], truncatedFiles: null } as DiffSummary;
            })
            .then((diffSummary) => ({
              sha: c.sha,
              message: c.message,
              diffSummary,
            }))
        )
      );

      // Enqueue classify call on the shared queue (shared-queue invariant).
      const resp = await queue.add(() =>
        invokePythonAgent(inputs, includeExplanation)
      );
      if (!resp) continue;
      llmBatches++;
      const byIndex = new Map<string, ClassifyResult>(
        resp.results.map((r) => [r.sha, r])
      );
      await prisma.$transaction(
        batch.map((c) => {
          const r = byIndex.get(c.sha);
          if (!r) {
            // COST-02: the Python response omitted this sha. Re-pend it
            // DIRECTLY by deleting its classifying row so the next
            // runClassifier pending query (classification IS NULL) re-selects
            // it. The old code backdated classifiedAt by 6 min to lean on the
            // 5-min watchdog; the watchdog cutoff is now 65 min (paused-batch
            // safety), so a backdate would no longer be reclaimed. Deletion
            // decouples missing-SHA recovery from the watchdog entirely.
            return prisma.commitClassification.delete({
              where: { repoId_commitSha: { repoId, commitSha: c.sha } },
            });
          }
          return prisma.commitClassification.update({
            where: { repoId_commitSha: { repoId, commitSha: c.sha } },
            data: {
              types: JSON.stringify([r.type]),
              domains: JSON.stringify(r.domains),
              explanation: includeExplanation ? r.explanation ?? null : null,
              modelUsed: PINNED_MODEL,
              classifyingVersion: CLASSIFYING_VERSION,
              status: "classified",
              classifiedAt: new Date(),
            },
          });
        })
      );

      // Log usage (one row per successful batch).
      const inputTokens =
        PROMPT_OVERHEAD_INPUT + batch.length * TOKENS_PER_COMMIT_INPUT;
      const outputTokens =
        batch.length *
        (includeExplanation
          ? TOKENS_PER_COMMIT_OUTPUT_EXPLAIN
          : TOKENS_PER_COMMIT_OUTPUT_LABELS);
      await logUsage({
        feature: "classifier",
        provider: "anthropic",
        model: PINNED_MODEL,
        inputTokens,
        outputTokens,
      });
    } catch (err) {
      console.error("classifier batch failed:", err);
      // Log an input-only AIUsage row so the daily-cap accounting reflects
      // the attempt (prevents runaway retries from blowing the budget).
      await logUsage({
        feature: "classifier",
        provider: "anthropic",
        model: PINNED_MODEL,
        inputTokens:
          PROMPT_OVERHEAD_INPUT + batch.length * TOKENS_PER_COMMIT_INPUT,
        outputTokens: 0,
      });
      // Rows stay as 'classifying'; watchdog reclaims them after ≥65 min
      // (raised for paused-batch safety, COST-02).
    }
  }

  // Pass 3: merges (first-parents now have fresh classifications).
  // COST-04(b): process OLDEST-first. `merges` inherits committedAt:desc
  // (newest-first) from the pending query (:orderBy), but labelDeterministic
  // reads the first-parent's classification — so a merge-of-merge must have its
  // OLDER first-parent merge labeled BEFORE it, otherwise it reads an
  // unclassified parent and falls back to `chore`. Reversing gives oldest-first.
  merges.reverse();
  for (const c of merges) {
    await labelDeterministic(repoId, c);
    deterministicMerges++;
  }

  return {
    processed: deterministicReverts + deterministicMerges + llmBatches * 20,
    deterministicReverts,
    deterministicMerges,
    llmBatches,
    paused: false,
  };
  } finally {
    // COST-01: release the single-flight lock even on throw / early return
    // (the cap-blocked path also returns from inside this try).
    await releaseClassifierLock({ repoId });
  }
}
