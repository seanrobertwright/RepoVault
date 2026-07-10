/**
 * Sync orchestrator — stitches Plans 16-02 and 16-03 primitives together
 * into an end-to-end `runSync()` pipeline (SYNC-01).
 *
 * `enqueueSync(args)` acquires the single-flight lock, returns `{jobId}`
 * synchronously, and fires `runSync` asynchronously via `queueMicrotask`
 * so the HTTP response can complete before the sync touches GitHub.
 *
 * `runSync(args)` executes the RESEARCH.md §Pattern 3 sequence:
 *   1. `UPDATE SyncJob SET status='running'`
 *   2. `withGitHubToken(userId, ...)` — silent 401 refresh wrapper (SYNC-09)
 *   3. `probeRepo` → staleness gate via `isStale` (SYNC-05)
 *   4. `streamCommits` paginates /commits?sha=<default>&per_page=100
 *   5. `persistCommits` batched INSERT OR IGNORE every 500
 *   6. `fetchBranches` + `fetchGitTags` + persist → flip default branch
 *   7. `enrichCommitPRs` (GraphQL associatedPullRequests, SYNC-04)
 *   8. `reconcileReachability` — force-push BFS (SYNC-06); skipped on first sync
 *   9. `estimateCommitCount` via Link rel="last" probe → `SyncState.commitCountHint`
 *  10. `releaseSyncLock(status=completed)` — or in the catch block, status=failed
 *
 * Every REST fetcher inside this module is wired to `queueFetch` (Plan 16-03)
 * so all GitHub traffic passes through the shared `PQueue(concurrency=4)`.
 */
import { prisma } from "@/lib/prisma";
import { acquireSyncLock, releaseSyncLock } from "./lock";
import { probeRepo, isStale } from "./probe";
import { streamCommits } from "./fetch-commits";
import { fetchBranches, fetchGitTags } from "./fetch-branches-tags";
import { persistCommits, persistBranches, persistGitTags } from "./persist";
import { reconcileReachability } from "./reachability";
import { queueFetch } from "./queue";
import { handleRateLimit } from "./ratelimit";
import { withGitHubToken } from "./token";
import { enrichCommitPRs } from "./enrich-prs";
import { estimateCommitCount } from "./commit-count-hint";
import type { CachedFetchResult } from "@/lib/github-cache";
import type { SyncJobKind } from "@/lib/graph/types";

const INITIAL_CAP = 2000; // CONTEXT.md §Initial-fetch scope — cap commits per sync

// Queue-wrapped fetcher adapter. queueFetch requires userId; the sync
// fetcher modules have an optional userId — we always supply one, so we
// wrap queueFetch in a `cachedGitHubFetch`-shaped thunk.
function makeQueuedFetcher(userId: string) {
  return async (
    url: string,
    token: string,
    _userId?: string
  ): Promise<CachedFetchResult> => queueFetch(url, token, _userId ?? userId);
}

export interface EnqueueSyncArgs {
  userId: string;
  owner: string;
  name: string;
  kind?: SyncJobKind;
}

/**
 * Acquire the single-flight lock, schedule `runSync` in the event loop's
 * next microtask, and return `{jobId}` to the HTTP handler. The handler
 * writes the 202 response before `runSync` touches GitHub.
 */
export async function enqueueSync(
  args: EnqueueSyncArgs
): Promise<{ jobId: string }> {
  const fullName = `${args.owner}/${args.name}`;
  const repo = await prisma.repo.findFirst({
    where: { fullName, userId: args.userId },
    select: { id: true },
  });
  if (!repo) throw new Error(`Repo not found: ${fullName}`);

  const lock = await acquireSyncLock({
    repoId: repo.id,
    kind: args.kind ?? "full",
  });

  // Fire-and-forget — HTTP response returns before runSync starts writing.
  queueMicrotask(() => {
    void runSync({
      jobId: lock.jobId,
      userId: args.userId,
      repoId: repo.id,
      owner: args.owner,
      name: args.name,
    });
  });

  return { jobId: lock.jobId };
}

export interface RunSyncArgs {
  jobId: string;
  userId: string;
  repoId: string;
  owner: string;
  name: string;
}

export async function runSync(args: RunSyncArgs): Promise<void> {
  try {
    await prisma.syncJob.update({
      where: { id: args.jobId },
      data: { status: "running" },
    });

    await withGitHubToken(args.userId, async (token) => {
      const queuedFetcher = makeQueuedFetcher(args.userId);

      // Step 1: staleness probe (SYNC-05)
      const probe = await probeRepo(
        { owner: args.owner, name: args.name, token, userId: args.userId },
        queuedFetcher
      );

      const syncState = await prisma.syncState.findUnique({
        where: { repoId: args.repoId },
      });

      if (syncState && !isStale(syncState, probe.pushedAt)) {
        // SYNC-05 gate — repo has not been pushed since last incremental sync.
        await releaseSyncLock({
          jobId: args.jobId,
          status: "completed",
          lastError: null,
        });
        return;
      }

      // Step 2: paginate commits on default branch, batched persist.
      const freshCommitShas: string[] = [];
      let newTipSha: string | null = null;
      for await (const page of streamCommits(
        {
          owner: args.owner,
          name: args.name,
          defaultBranch: probe.defaultBranch,
          token,
          userId: args.userId,
          opts: { cap: INITIAL_CAP },
        },
        queuedFetcher
      )) {
        if (newTipSha === null && page.commits.length > 0) {
          // REST returns newest-first; the first commit on the first page
          // is the default-branch tip at sync time.
          newTipSha = page.commits[0].sha;
        }
        await persistCommits({
          repoId: args.repoId,
          commits: page.commits,
          jobId: args.jobId,
        });
        for (const c of page.commits) freshCommitShas.push(c.sha);
        handleRateLimit({
          rateLimitRemaining: page.rateLimitRemaining,
          rateLimitReset: page.rateLimitReset,
        });
      }

      // Step 3: branches + tags (SYNC-03).
      const branches = await fetchBranches(
        { owner: args.owner, name: args.name, token, userId: args.userId },
        queuedFetcher
      );
      const tags = await fetchGitTags(
        { owner: args.owner, name: args.name, token, userId: args.userId },
        queuedFetcher
      );
      await persistBranches({ repoId: args.repoId, branches });
      // persistBranches resets isDefault to false for every row (Pitfall 5);
      // mark the probe's default branch as default post-persist.
      await prisma.branch.updateMany({
        where: { repoId: args.repoId, name: probe.defaultBranch },
        data: { isDefault: true },
      });
      await persistGitTags({ repoId: args.repoId, tags });

      // Step 4: PR enrichment via GraphQL associatedPullRequests (SYNC-04).
      await enrichCommitPRs({
        repoId: args.repoId,
        owner: args.owner,
        name: args.name,
        commitShas: freshCommitShas,
        token,
        userId: args.userId,
      });

      // Step 5: force-push reconciliation (SYNC-06).
      // reconcileReachability is a no-op when oldTipSha is null (first sync).
      if (newTipSha) {
        await reconcileReachability(
          args.repoId,
          syncState?.lastSyncedTipSha ?? null,
          newTipSha
        );
      }

      // Step 6: estimate repo total commit count via Link rel="last" probe.
      // Phase 19's graph panel renders "Showing 2,000 of ~5,400" from this.
      // Must NOT be `freshCommitShas.length` — that's just the INITIAL_CAP.
      const estimatedTotal = await estimateCommitCount(
        {
          owner: args.owner,
          name: args.name,
          defaultBranch: probe.defaultBranch,
          token,
          userId: args.userId,
        },
        queuedFetcher
      );
      const commitCountHint = estimatedTotal ?? freshCommitShas.length;

      // Step 7: update SyncState (SYNC-08 supporting data).
      const now = new Date();
      await prisma.syncState.upsert({
        where: { repoId: args.repoId },
        create: {
          repoId: args.repoId,
          lastSyncedTipSha: newTipSha,
          lastIncrementalAt: now,
          lastFullSyncAt: now,
          commitCountHint,
          totalBranches: branches.length,
        },
        update: {
          lastSyncedTipSha: newTipSha ?? syncState?.lastSyncedTipSha ?? null,
          lastIncrementalAt: now,
          lastFullSyncAt: now,
          commitCountHint,
          totalBranches: branches.length,
        },
      });

      await releaseSyncLock({
        jobId: args.jobId,
        status: "completed",
        lastError: null,
      });

      // Plan 24-09: auto-trigger the GitGowen layout compute on happy-path
      // completion only (same gating as the 17-02 classifier trigger below —
      // NOT on the staleness-skip early return and NOT on the catch/failure
      // path). Layout depends only on the commit DAG, not on classification, so
      // the two triggers are independent and their order does not matter.
      // Dynamic import keeps the layout module graph off the sync hot path;
      // fire-and-forget (never awaited on the HTTP path) with a .catch so a
      // layout failure logs and can never break or slow sync.
      queueMicrotask(() => {
        import("@/lib/graph/layout")
          .then(({ computeAndPersistLayout }) =>
            computeAndPersistLayout(args.repoId)
          )
          .catch((err) =>
            console.error("layout auto-trigger error:", err)
          );
      });

      // Plan 17-02: auto-trigger the classifier on happy-path completion
      // only (NOT on staleness-skip — no new commits — and NOT on failure).
      // Dynamic import keeps the classifier graph out of the sync hot path.
      queueMicrotask(() => {
        import("@/lib/graph/classifier")
          .then(({ runClassifier }) =>
            runClassifier({ repoId: args.repoId, userId: args.userId })
          )
          .catch((err) =>
            console.error("classifier auto-trigger error:", err)
          );
      });
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("runSync error:", err);
    await releaseSyncLock({
      jobId: args.jobId,
      status: "failed",
      lastError: message,
    });
  }
}
