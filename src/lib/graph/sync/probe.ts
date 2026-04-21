/**
 * REST /repos/:owner/:name staleness probe for the sync worker (SYNC-05).
 *
 * probeRepo() hits the repository endpoint exactly once per sync kickoff to
 * read the current default_branch and pushed_at timestamp. isStale() compares
 * that timestamp against SyncState.lastIncrementalAt to decide whether to
 * paginate commits at all (Pitfall 8 — this REST call still counts against
 * the 5000 req/hour budget even on a 304, so only call it once per sync).
 *
 * Accepts an injected `fetcher` so tests can swap in mocks and Plan 16-04 can
 * wire the queue-wrapped fetcher from Plan 16-03 without this module
 * importing the queue directly.
 */
import type { cachedGitHubFetch } from "@/lib/github-cache";

export interface RepoProbe {
  defaultBranch: string;
  pushedAt: Date;
}

export async function probeRepo(
  args: { owner: string; name: string; token: string; userId: string },
  fetcher: typeof cachedGitHubFetch
): Promise<RepoProbe> {
  const url = `https://api.github.com/repos/${args.owner}/${args.name}`;
  const { data } = await fetcher(url, args.token, args.userId);
  const repo = data as { default_branch: string; pushed_at: string };
  return {
    defaultBranch: repo.default_branch,
    pushedAt: new Date(repo.pushed_at),
  };
}

/**
 * SYNC-05 staleness gate.
 *
 * Returns true when the repo MAY have new commits since the last incremental
 * sync; false when the pushed_at timestamp proves nothing has changed. First
 * sync (lastIncrementalAt === null) always treats as stale.
 */
export function isStale(
  syncState: { lastIncrementalAt: Date | null },
  pushedAt: Date
): boolean {
  if (!syncState.lastIncrementalAt) return true;
  return pushedAt.getTime() > syncState.lastIncrementalAt.getTime();
}
