/**
 * Force-push reconciliation via BFS over CommitParent (SYNC-06).
 *
 * When a repo's default-branch tip moves from oldTip to newTip, some commits
 * may become unreachable (force-push, squash-merge, rebase) and others may
 * become reachable again (git reset back to a previous tip). We resolve both
 * directions by:
 *   1. BFS-walking parents from oldTip → reachableFromOld
 *   2. BFS-walking parents from newTip → reachableFromNew
 *   3. unreachable = (reachableFromOld \ reachableFromNew)
 *   4. reachable-again = any Commit row currently marked unreachable whose
 *      sha is in reachableFromNew
 * Both updates run inside one $transaction to keep the flag consistent.
 *
 * First sync (oldTipSha === null) is a no-op: nothing was persisted before
 * so nothing can be unreachable.
 */
import { prisma } from "@/lib/prisma";

export async function bfsAncestors(
  repoId: string,
  fromSha: string
): Promise<Set<string>> {
  const seen = new Set<string>([fromSha]);
  const queue = [fromSha];

  while (queue.length > 0) {
    // Slice 500 at a time so the IN clause stays well under SQLite's parser
    // variable limit; BFS frontier size is bounded by the graph width.
    const frontier = queue.splice(0, 500);
    const parents = await prisma.commitParent.findMany({
      where: { child: { repoId }, childSha: { in: frontier } },
      select: { parentSha: true },
    });
    for (const { parentSha } of parents) {
      if (!seen.has(parentSha)) {
        seen.add(parentSha);
        queue.push(parentSha);
      }
    }
  }

  return seen;
}

export async function reconcileReachability(
  repoId: string,
  oldTipSha: string | null,
  newTipSha: string
): Promise<{ markedUnreachable: string[]; markedReachableAgain: string[] }> {
  if (!oldTipSha || oldTipSha === newTipSha) {
    return { markedUnreachable: [], markedReachableAgain: [] };
  }

  const reachableFromNew = await bfsAncestors(repoId, newTipSha);
  const reachableFromOld = await bfsAncestors(repoId, oldTipSha);

  const nowUnreachable = [...reachableFromOld].filter(
    (sha) => !reachableFromNew.has(sha)
  );
  const reachableAgainRows = await prisma.commit.findMany({
    where: {
      repoId,
      unreachable: true,
      sha: { in: [...reachableFromNew] },
    },
    select: { sha: true },
  });
  const nowReachableAgain = reachableAgainRows.map((c) => c.sha);

  await prisma.$transaction([
    prisma.commit.updateMany({
      where: { repoId, sha: { in: nowUnreachable } },
      data: { unreachable: true },
    }),
    prisma.commit.updateMany({
      where: { repoId, sha: { in: nowReachableAgain } },
      data: { unreachable: false },
    }),
  ]);

  return {
    markedUnreachable: nowUnreachable,
    markedReachableAgain: nowReachableAgain,
  };
}
