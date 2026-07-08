/**
 * enrichCommitPRs — per-commit PR enrichment via GraphQL (SYNC-04).
 *
 * For each SHA, issues `repository.object.associatedPullRequests(first: 1)`
 * through the shared `queueGraphQL` (SYNC-11: the concurrency-4 p-queue that
 * caps REST + GraphQL together) and upserts both `PullRequest` (by
 * [repoId, number]) and `PullRequestCommit` (by [prId, commitSha]) rows.
 *
 * After every result we call `handleGraphQLRateLimit` (FOUND-03): a GraphQL
 * rate-limit (remaining == 0) pauses the shared queue until the reset instead
 * of hard-failing the sync while ~2000 sequential PR queries fire past a
 * paused REST bucket.
 *
 * The `rateLimit { cost remaining resetAt nodeCount }` block is REQUIRED in
 * every GraphQL query (PITFALLS.md #4) — without it GitHub returns HTTP 200
 * with missing data when the secondary budget trips.
 */
import { prisma } from "@/lib/prisma";
import { queueGraphQL } from "./queue";
import { handleGraphQLRateLimit } from "./ratelimit";
import type { PullRequestNode } from "@/lib/graph/types";

// DO NOT MODIFY this query text without also updating tests — the cache key
// hashes the normalized query, so any whitespace-significant change rotates
// every cached entry.
export const COMMIT_PR_QUERY = `
query CommitPR($owner: String!, $name: String!, $oid: GitObjectID!) {
  rateLimit { cost remaining resetAt nodeCount }
  repository(owner: $owner, name: $name) {
    object(oid: $oid) {
      ... on Commit {
        oid
        associatedPullRequests(first: 1, orderBy: {field: UPDATED_AT, direction: DESC}) {
          nodes {
            number title state url
            author { login }
            baseRefName headRefName
            mergedAt closedAt createdAt updatedAt
            mergeCommit { oid }
          }
        }
      }
    }
  }
}`;

interface CommitPRResponse {
  rateLimit: {
    cost: number;
    remaining: number;
    resetAt: string;
    nodeCount: number;
  };
  repository: {
    object:
      | {
          oid: string;
          associatedPullRequests: { nodes: PullRequestNode[] };
        }
      | null;
  } | null;
}

export interface EnrichCommitPRsArgs {
  repoId: string;
  owner: string;
  name: string;
  commitShas: string[];
  token: string;
  userId: string;
}

export interface EnrichCommitPRsResult {
  totalRateLimitCost: number;
  prsPersisted: number;
}

export async function enrichCommitPRs(
  args: EnrichCommitPRsArgs
): Promise<EnrichCommitPRsResult> {
  let totalRateLimitCost = 0;
  let prsPersisted = 0;

  for (const sha of args.commitShas) {
    const result = await queueGraphQL<CommitPRResponse>(
      COMMIT_PR_QUERY,
      { owner: args.owner, name: args.name, oid: sha },
      args.token,
      args.userId
    );
    totalRateLimitCost += result.rateLimitCost;

    // FOUND-03: a GraphQL rate limit (remaining == 0) pauses the shared queue
    // until the reset instant (epoch ms), so subsequent enrichment queries
    // drain against the paused bucket instead of hard-failing the sync.
    handleGraphQLRateLimit({
      rateLimitRemaining: result.rateLimitRemaining,
      rateLimitResetAt: result.rateLimitResetAt,
    });

    const nodes =
      result.data.repository?.object?.associatedPullRequests?.nodes ?? [];

    for (const pr of nodes) {
      const persisted = await prisma.pullRequest.upsert({
        where: {
          repoId_number: { repoId: args.repoId, number: pr.number },
        },
        create: {
          repoId: args.repoId,
          number: pr.number,
          title: pr.title,
          state: pr.state.toLowerCase(),
          authorLogin: pr.author?.login ?? null,
          baseBranch: pr.baseRefName,
          headBranch: pr.headRefName,
          headSha: sha,
          mergeCommitSha: pr.mergeCommit?.oid ?? null,
          url: pr.url,
          createdAt: new Date(pr.createdAt),
          updatedAt: new Date(pr.updatedAt),
          closedAt: pr.closedAt ? new Date(pr.closedAt) : null,
          mergedAt: pr.mergedAt ? new Date(pr.mergedAt) : null,
        },
        update: {
          title: pr.title,
          state: pr.state.toLowerCase(),
          authorLogin: pr.author?.login ?? null,
          baseBranch: pr.baseRefName,
          headBranch: pr.headRefName,
          mergeCommitSha: pr.mergeCommit?.oid ?? null,
          url: pr.url,
          updatedAt: new Date(pr.updatedAt),
          closedAt: pr.closedAt ? new Date(pr.closedAt) : null,
          mergedAt: pr.mergedAt ? new Date(pr.mergedAt) : null,
        },
      });

      await prisma.pullRequestCommit.upsert({
        where: {
          prId_commitSha: { prId: persisted.id, commitSha: sha },
        },
        // FOUND-07: PullRequestCommit now carries repoId for the composite FK
        // into Commit(repoId, sha).
        create: { prId: persisted.id, repoId: args.repoId, commitSha: sha },
        update: {},
      });
      prsPersisted++;
    }
  }

  return { totalRateLimitCost, prsPersisted };
}
