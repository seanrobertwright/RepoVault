/**
 * commit-count-hint — Repo total commit estimator (CONTEXT.md §Claude's Discretion).
 *
 * Issues one REST probe against `GET /repos/:o/:n/commits?per_page=1&sha=<defaultBranch>`
 * and parses the `Link: rel="last"` header. Because `per_page=1`, the
 * `page=N` of the rel="last" entry IS the total commit count on that branch.
 *
 * Used by Plan 16-04's `runSync` to populate `SyncState.commitCountHint`
 * so Phase 19 can render headers like "Showing 2,000 of ~5,400 commits"
 * even when the initial fetch only pulled the first 2,000.
 *
 * Returns `null` when the Link header is absent (small repo, all commits
 * on a single page); the caller falls back to the actual fetched count.
 */
import type { cachedGitHubFetch } from "@/lib/github-cache";

/**
 * Parses a GitHub `Link` header and returns the page number from the
 * `rel="last"` entry, or null if absent.
 *
 * Example input:
 *   `<https://api.github.com/.../commits?per_page=1&page=54>; rel="last"`
 * Returns: 54
 *
 * For per_page=1, the rel=last page number IS the total commit count.
 */
export function parseLinkLastPage(linkHeader: string | null): number | null {
  if (!linkHeader) return null;
  const m = linkHeader.match(/<[^>]+[?&]page=(\d+)[^>]*>;\s*rel="last"/);
  if (!m) return null;
  const n = Number.parseInt(m[1], 10);
  return Number.isFinite(n) ? n : null;
}

export interface EstimateArgs {
  owner: string;
  name: string;
  defaultBranch: string;
  token: string;
  userId: string;
}

/**
 * Issues a single REST probe with `per_page=1` and reads the
 * `Link: rel="last"` page number as a total-commit estimate.
 *
 * Returns null when the repo is small enough that GitHub does not emit a
 * Link header (single page). Callers fall back to the actual fetched count.
 */
export async function estimateCommitCount(
  args: EstimateArgs,
  fetcher: typeof cachedGitHubFetch
): Promise<number | null> {
  const url =
    `https://api.github.com/repos/${args.owner}/${args.name}/commits` +
    `?per_page=1&sha=${encodeURIComponent(args.defaultBranch)}`;
  const result = await fetcher(url, args.token, args.userId);
  return parseLinkLastPage(result.link ?? null);
}
