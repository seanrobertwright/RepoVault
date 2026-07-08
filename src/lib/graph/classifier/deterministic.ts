/**
 * Deterministic classifier — reverts + merges bypass the LLM entirely.
 *
 * - Reverts: message starts with exact prefix "Revert " (case-sensitive per
 *   CONTEXT.md §"Deterministic bypass"; matches `git revert` CLI default).
 * - Merges: commit has >= 2 parents (parentIndex 0..N-1 rows). First-parent
 *   inheritance means the merge's type follows the trunk, which preserves
 *   "what shipped on main" semantics.
 *
 * Writes CommitClassification rows with modelUsed='deterministic-revert' or
 * 'deterministic-merge' — Plan 17-03's UI distinguishes these from LLM rows.
 */
import { prisma } from "@/lib/prisma";
import { CLASSIFYING_VERSION } from "./version";
import type { CommitType } from "./types";

export function isRevert(commit: { message: string }): boolean {
  return commit.message.startsWith("Revert ") || commit.message.startsWith("Revert:");
}

export async function isMerge(repoId: string, sha: string): Promise<boolean> {
  const count = await prisma.commitParent.count({
    where: { repoId, childSha: sha },
  });
  return count >= 2;
}

async function writeClassification(
  repoId: string,
  commitSha: string,
  type: CommitType,
  domains: string[],
  modelUsed: string
): Promise<void> {
  const now = new Date();
  await prisma.commitClassification.upsert({
    where: { repoId_commitSha: { repoId, commitSha } },
    create: {
      repoId,
      commitSha,
      types: JSON.stringify([type]),
      domains: JSON.stringify(domains),
      modelUsed,
      // COST-03: stamp the current version so a re-classified revert/merge is
      // not re-pended forever after a CLASSIFYING_VERSION bump. Mirrors the LLM
      // path (classifier.ts). The schema default (1) is NOT relied upon.
      classifyingVersion: CLASSIFYING_VERSION,
      status: "classified",
      classifiedAt: now,
    },
    update: {
      types: JSON.stringify([type]),
      domains: JSON.stringify(domains),
      modelUsed,
      classifyingVersion: CLASSIFYING_VERSION,
      status: "classified",
      classifiedAt: now,
    },
  });
}

/**
 * Attempt deterministic classification. Returns true if the commit was
 * classified deterministically (caller should remove from LLM-bound list).
 */
export async function labelDeterministic(
  repoId: string,
  commit: {
    sha: string;
    message: string;
  }
): Promise<boolean> {
  if (isRevert(commit)) {
    await writeClassification(
      repoId,
      commit.sha,
      "revert",
      [],
      "deterministic-revert"
    );
    return true;
  }
  if (await isMerge(repoId, commit.sha)) {
    const firstParent = await prisma.commitParent.findFirst({
      where: { repoId, childSha: commit.sha, parentIndex: 0 },
      include: { parent: { include: { classification: true } } },
    });
    const raw = firstParent?.parent.classification?.types;
    let inherited: CommitType = "chore";
    if (raw) {
      try {
        const arr = JSON.parse(raw) as CommitType[];
        if (arr[0]) inherited = arr[0];
      } catch {
        /* keep chore fallback */
      }
    }
    await writeClassification(
      repoId,
      commit.sha,
      inherited,
      [],
      "deterministic-merge"
    );
    return true;
  }
  return false;
}
