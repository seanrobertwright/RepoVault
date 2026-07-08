/**
 * Watchdog — deletes CommitClassification rows that have been stuck in
 * status='classifying' for longer than the stale cutoff (COST-02: 65 min).
 *
 * The cutoff must exceed the worst-case rate-limit queue pause: a batch can be
 * p-queue-paused up to ~1hr by a 429 primary-window reset and is still LIVE.
 * A 5-min cutoff (the original) would delete those paid/in-flight rows,
 * causing P2025 update failures and double-counted error-path AIUsage. 65 min
 * covers a full ~1hr pause plus batch runtime. Missing-SHA recovery is handled
 * directly in runClassifier (re-pend, not backdate) so it is decoupled from
 * this raised cutoff.
 *
 * Deletion (not update) means the next runClassifier pass re-queries those
 * commits as "pending" (no classification row) and retries from scratch.
 * This is safer than leaving half-updated rows around.
 */
import { prisma } from "@/lib/prisma";

const WATCHDOG_STALE_MS = 65 * 60 * 1000;

export async function resetStuckClassifications(
  repoId?: string
): Promise<number> {
  const cutoff = new Date(Date.now() - WATCHDOG_STALE_MS);
  // FOUND-07: CommitClassification rows now carry repoId. When a caller runs
  // the watchdog as part of a specific repo's classify pass, scope the sweep to
  // that repo so it never reclaims another repo's live (paused) batch; with no
  // repoId the global sweep remains valid for a cron/maintenance caller.
  const res = await prisma.commitClassification.deleteMany({
    where: {
      status: "classifying",
      classifiedAt: { lt: cutoff },
      ...(repoId ? { repoId } : {}),
    },
  });
  return res.count;
}
