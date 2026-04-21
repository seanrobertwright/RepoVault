/**
 * Watchdog — deletes CommitClassification rows that have been stuck in
 * status='classifying' for longer than 5 minutes.
 *
 * Deletion (not update) means the next runClassifier pass re-queries those
 * commits as "pending" (no classification row) and retries from scratch.
 * This is safer than leaving half-updated rows around.
 */
import { prisma } from "@/lib/prisma";

const FIVE_MIN_MS = 5 * 60 * 1000;

export async function resetStuckClassifications(): Promise<number> {
  const cutoff = new Date(Date.now() - FIVE_MIN_MS);
  const res = await prisma.commitClassification.deleteMany({
    where: { status: "classifying", classifiedAt: { lt: cutoff } },
  });
  return res.count;
}
