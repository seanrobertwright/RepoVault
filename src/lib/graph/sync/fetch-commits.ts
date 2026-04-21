/**
 * Streaming REST commit fetcher for the sync worker (SYNC-02).
 *
 * streamCommits yields one page (up to 100 commits) at a time from
 * /repos/:o/:n/commits?sha=<defaultBranch>&per_page=100&page=N, stopping
 * when either:
 *   - the cap is reached (opts.cap — CONTEXT.md defaults to 2000 for a
 *     bootstrap sync),
 *   - the server returns an empty page,
 *   - the Link header's rel="next" is absent (hasMore === false).
 *
 * Accepts a dependency-injected `fetcher` (cachedGitHubFetch-shaped) so that
 * Plan 16-04's orchestrator can wrap it with the Plan 16-03 queue and tests
 * can mock it.
 */
import type { cachedGitHubFetch } from "@/lib/github-cache";
import type { GitHubCommit } from "@/lib/graph/types";

export interface StreamCommitsArgs {
  owner: string;
  name: string;
  defaultBranch: string;
  token: string;
  userId: string;
  opts: {
    /** Hard cap on total commits yielded across all pages. */
    cap: number;
    /** Optional ISO8601 timestamp — only return commits newer than this. */
    since?: string;
  };
}

export interface CommitPage {
  commits: GitHubCommit[];
  rateLimitRemaining: number;
  rateLimitReset: number;
  pageIndex: number;
}

export async function* streamCommits(
  args: StreamCommitsArgs,
  fetcher: typeof cachedGitHubFetch
): AsyncGenerator<CommitPage> {
  let page = 1;
  let fetched = 0;

  while (fetched < args.opts.cap) {
    const url =
      `https://api.github.com/repos/${args.owner}/${args.name}/commits` +
      `?sha=${encodeURIComponent(args.defaultBranch)}` +
      `&per_page=100&page=${page}` +
      (args.opts.since ? `&since=${encodeURIComponent(args.opts.since)}` : "");

    const { data, hasMore, rateLimitRemaining, rateLimitReset } = await fetcher(
      url,
      args.token,
      args.userId
    );

    const commits = data as GitHubCommit[];
    if (commits.length === 0) break;

    const remaining = args.opts.cap - fetched;
    const slice = commits.slice(0, remaining);
    yield { commits: slice, rateLimitRemaining, rateLimitReset, pageIndex: page };

    fetched += slice.length;

    // Stop if: server says no more, OR we trimmed the page because we hit the cap.
    if (!hasMore || slice.length < commits.length) break;
    page++;
  }
}
