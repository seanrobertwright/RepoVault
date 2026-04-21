/**
 * REST /branches and /tags fetchers for the sync worker (SYNC-03).
 *
 * Paginate to completion (branches + git tags are small — hundreds at most)
 * and return a flat array. Injectable fetcher matches Plan 02's pattern.
 */
import type { cachedGitHubFetch } from "@/lib/github-cache";
import type { GitHubBranch, GitHubTag } from "@/lib/graph/types";

async function paginateAll<T>(
  baseUrl: string,
  token: string,
  userId: string,
  fetcher: typeof cachedGitHubFetch
): Promise<T[]> {
  const out: T[] = [];
  let page = 1;
  // Bound the loop defensively — 10k items at per_page=100 = 100 pages.
  for (let guard = 0; guard < 200; guard++) {
    const url = `${baseUrl}&page=${page}`;
    const { data, hasMore } = await fetcher(url, token, userId);
    const items = data as T[];
    if (items.length === 0) break;
    out.push(...items);
    if (!hasMore) break;
    page++;
  }
  return out;
}

export async function fetchBranches(
  args: { owner: string; name: string; token: string; userId: string },
  fetcher: typeof cachedGitHubFetch
): Promise<GitHubBranch[]> {
  const base = `https://api.github.com/repos/${args.owner}/${args.name}/branches?per_page=100`;
  return paginateAll<GitHubBranch>(base, args.token, args.userId, fetcher);
}

export async function fetchGitTags(
  args: { owner: string; name: string; token: string; userId: string },
  fetcher: typeof cachedGitHubFetch
): Promise<GitHubTag[]> {
  const base = `https://api.github.com/repos/${args.owner}/${args.name}/tags?per_page=100`;
  return paginateAll<GitHubTag>(base, args.token, args.userId, fetcher);
}
