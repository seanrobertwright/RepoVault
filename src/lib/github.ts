import { logger } from "@/lib/logger";

const GITHUB_API_BASE = "https://api.github.com";

interface GitHubRepo {
  id: number;
  full_name: string;
  name: string;
  owner: {
    login: string;
  };
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  archived: boolean;
  fork: boolean;
  pushed_at: string | null;
  topics?: string[];
}

interface GitHubRelease {
  tag_name: string;
  name: string | null;
  published_at: string | null;
  html_url: string;
}

export interface NormalizedRepo {
  githubId: number;
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  openIssuesCount: number;
  isArchived: boolean;
  isFork: boolean;
  lastActivityAt: Date | null;
  topics: string[];
}

export interface NormalizedRelease {
  tagName: string;
  name: string | null;
  publishedAt: Date | null;
  url: string;
}

/**
 * Typed result for the REST search/trending fetchers (FOUND-05).
 *
 * Replaces the old silent `return []` on a 403/429 rate limit so callers can
 * tell "rate-limited (recoverable, here's when)" apart from a genuinely empty
 * result. `resetAt` is epoch SECONDS (straight from GitHub's
 * `x-ratelimit-reset` header) — do NOT multiply by 1000 here; the UI does the
 * seconds→ms conversion.
 */
export type RepoFetchResult =
  | { ok: true; repos: NormalizedRepo[] }
  | { ok: false; rateLimited: true; resetAt: number | undefined };

/**
 * Check if a GitHub API response hit the rate limit.
 * Returns rate limit info if rate-limited, null otherwise.
 */
export function checkRateLimit(response: Response): { rateLimitReset?: number } | null {
  if (
    response.status === 403 &&
    response.headers.get("x-ratelimit-remaining") === "0"
  ) {
    const resetHeader = response.headers.get("x-ratelimit-reset");
    return { rateLimitReset: resetHeader ? Number(resetHeader) : undefined };
  }
  return null;
}

class GitHubApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public rateLimitReset?: number
  ) {
    super(message);
    this.name = "GitHubApiError";
  }
}

/**
 * Parse the Link header from GitHub API responses to find the next page URL.
 */
function parseNextPageUrl(linkHeader: string | null): string | null {
  if (!linkHeader) return null;

  const links = linkHeader.split(",");
  for (const link of links) {
    const match = link.match(/<([^>]+)>;\s*rel="next"/);
    if (match) {
      return match[1];
    }
  }
  return null;
}

/**
 * Make an authenticated GET request to the GitHub API with error/rate-limit handling.
 */
export async function githubFetch(
  url: string,
  token: string
): Promise<Response> {
  const start = Date.now();

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.v3+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });

  const meta = {
    url,
    status: response.status,
    durationMs: Date.now() - start,
    rateLimitRemaining: response.headers.get("x-ratelimit-remaining"),
    rateLimitReset: response.headers.get("x-ratelimit-reset"),
  };

  if (!response.ok) {
    const rateLimitReset = response.headers.get("x-ratelimit-reset");
    const resetTimestamp = rateLimitReset ? parseInt(rateLimitReset, 10) : undefined;

    if (response.status === 403) {
      const remaining = response.headers.get("x-ratelimit-remaining");
      if (remaining === "0") {
        const resetDate = resetTimestamp
          ? new Date(resetTimestamp * 1000).toISOString()
          : "unknown";
        logger.error("github_rate_limit", { ...meta, resetDate });
        throw new GitHubApiError(
          `GitHub API rate limit exceeded. Resets at ${resetDate}`,
          403,
          resetTimestamp
        );
      }
    }

    logger.error("github_api_error", { ...meta, statusText: response.statusText });
    throw new GitHubApiError(
      `GitHub API error: ${response.status} ${response.statusText}`,
      response.status,
      resetTimestamp
    );
  }

  logger.debug("github_api_ok", meta);
  return response;
}

/**
 * Logged GitHub API fetch for use in route handlers.
 * Non-throwing — returns the raw Response so routes can handle status codes themselves.
 * All calls are logged with timing, status, and rate limit headers.
 */
export async function fetchGitHub(
  url: string,
  token: string,
  options?: { method?: string; headers?: Record<string, string>; route?: string }
): Promise<Response> {
  const method = options?.method ?? "GET";
  const start = Date.now();

  logger.info("github_api_request", { url, method, route: options?.route });

  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.v3+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...options?.headers,
    },
  });

  const meta = {
    url,
    method,
    route: options?.route,
    status: response.status,
    durationMs: Date.now() - start,
    rateLimitRemaining: response.headers.get("x-ratelimit-remaining"),
    rateLimitReset: response.headers.get("x-ratelimit-reset"),
  };

  if (!response.ok && response.status !== 204) {
    logger.warn("github_api_non_ok", meta);
  } else {
    logger.debug("github_api_ok", meta);
  }

  return response;
}

/**
 * Fetch all pages of a paginated GitHub API endpoint.
 */
async function fetchAllPages<T>(
  initialUrl: string,
  token: string
): Promise<T[]> {
  const allItems: T[] = [];
  let url: string | null = initialUrl;

  while (url) {
    const response = await githubFetch(url, token);
    const items: T[] = await response.json();
    allItems.push(...items);

    const linkHeader = response.headers.get("link");
    url = parseNextPageUrl(linkHeader);
  }

  return allItems;
}

/**
 * Normalize a raw GitHub repo object into our app's format.
 */
function normalizeRepo(repo: GitHubRepo): NormalizedRepo {
  return {
    githubId: repo.id,
    fullName: repo.full_name,
    name: repo.name,
    owner: repo.owner.login,
    description: repo.description,
    url: repo.html_url,
    homepage: repo.homepage || null,
    language: repo.language,
    stargazersCount: repo.stargazers_count,
    forksCount: repo.forks_count,
    openIssuesCount: repo.open_issues_count,
    isArchived: repo.archived,
    isFork: repo.fork,
    lastActivityAt: repo.pushed_at ? new Date(repo.pushed_at) : null,
    topics: repo.topics || [],
  };
}

/**
 * Fetch all starred repos for the authenticated user.
 * Handles pagination automatically.
 */
export async function fetchStarredRepos(
  token: string
): Promise<NormalizedRepo[]> {
  const url = `${GITHUB_API_BASE}/user/starred?per_page=100&sort=updated&direction=desc`;
  const repos = await fetchAllPages<GitHubRepo>(url, token);
  return repos.map(normalizeRepo);
}

/**
 * Fetch all repos owned by the authenticated user.
 */
export async function fetchOwnedRepos(
  token: string
): Promise<NormalizedRepo[]> {
  const url = `${GITHUB_API_BASE}/user/repos?per_page=100&type=owner&sort=updated&direction=desc`;
  const repos = await fetchAllPages<GitHubRepo>(url, token);
  return repos.map(normalizeRepo);
}

/**
 * Fetch all forked repos for the authenticated user.
 * Filters the user's repos to only include forks.
 */
export async function fetchForkedRepos(
  token: string
): Promise<NormalizedRepo[]> {
  const url = `${GITHUB_API_BASE}/user/repos?per_page=100&type=forks&sort=updated&direction=desc`;
  const repos = await fetchAllPages<GitHubRepo>(url, token);
  return repos.filter((r) => r.fork).map(normalizeRepo);
}

/**
 * Fetch the latest release for a specific repo.
 * Returns null if the repo has no releases.
 */
export async function fetchRepoReleases(
  token: string,
  owner: string,
  repo: string
): Promise<NormalizedRelease | null> {
  try {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/releases/latest`;
    const response = await githubFetch(url, token);
    const release: GitHubRelease = await response.json();

    return {
      tagName: release.tag_name,
      name: release.name,
      publishedAt: release.published_at
        ? new Date(release.published_at)
        : null,
      url: release.html_url,
    };
  } catch (error) {
    // 404 means no releases exist for this repo — not an error
    if (error instanceof GitHubApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * Fetch the README for a repo, decode its base64 content, and extract the first image URL.
 * Converts relative image URLs into absolute raw.githubusercontent.com URLs.
 */
export async function fetchRepoReadmeImage(
  token: string,
  owner: string,
  repo: string,
  defaultBranch: string = "main" // GitHub API generally defaults to repo's default branch, but we'll use 'main/master' fallback in URLs
): Promise<string | null> {
  try {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/readme`;
    const response = await githubFetch(url, token);
    const data = await response.json();

    if (!data.content || data.encoding !== "base64") {
      return null;
    }

    // Decode base64 README content
    const content = Buffer.from(data.content, "base64").toString("utf-8");

    // Regular expressions to find the first image
    // Markdown: ![alt](url)
    const mdImageRegex = /!\[[\s\S]*?\]\((.*?)\)/;
    // HTML: <img src="url" />
    const htmlImageRegex = /<img[^>]+src=["']([^"']+)["']/i;

    let imageUrl = null;

    const mdMatch = content.match(mdImageRegex);
    if (mdMatch && mdMatch[1]) {
      imageUrl = mdMatch[1].trim();
      // Sometimes markdown links have titles like url "title", split by space
      imageUrl = imageUrl.split(/\s+/)[0]; 
    } else {
      const htmlMatch = content.match(htmlImageRegex);
      if (htmlMatch && htmlMatch[1]) {
        imageUrl = htmlMatch[1].trim();
      }
    }

    if (!imageUrl) return null;

    // Is it an absolute URL?
    if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) {
      return imageUrl;
    }

    // Convert relative URL to raw github URL
    // e.g. /docs/images/logo.png -> https://raw.githubusercontent.com/owner/repo/main/docs/images/logo.png
    const branchUrl = `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/`;
    // Clean up relative paths like "./", "/", or normal paths
    const cleanImagePath = imageUrl.replace(/^\.?\//, ""); 

    return branchUrl + cleanImagePath;
  } catch (error) {
    if (error instanceof GitHubApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * Fetch trending repositories from GitHub (created in the last 7 days, sorted by stars).
 */
export async function fetchTrendingRepos(
  token: string,
  limit: number = 20
): Promise<RepoFetchResult> {
  const date = new Date();
  date.setDate(date.getDate() - 7);
  const dateStr = date.toISOString().split("T")[0];

  const query = encodeURIComponent(`created:>${dateStr}`);
  const url = `${GITHUB_API_BASE}/search/repositories?q=${query}&sort=stars&order=desc&per_page=${limit}`;

  try {
    const response = await githubFetch(url, token);
    const data = await response.json();
    return { ok: true, repos: data.items ? data.items.map(normalizeRepo) : [] };
  } catch (error) {
    if (
      error instanceof GitHubApiError &&
      (error.status === 403 || error.status === 429)
    ) {
      return { ok: false, rateLimited: true, resetAt: error.rateLimitReset };
    }
    throw error;
  }
}

/**
 * Fetch trending repositories with configurable time window, language, and topic filters.
 */
export async function fetchTrendingByTimeWindow(
  token: string,
  options: {
    timeWindow: 'day' | 'week' | 'month';
    language?: string;
    topic?: string;
    limit?: number;
  }
): Promise<RepoFetchResult> {
  const daysBack = { day: 1, week: 7, month: 30 }[options.timeWindow];
  const date = new Date();
  date.setDate(date.getDate() - daysBack);
  const dateStr = date.toISOString().split("T")[0];

  let query = `created:>${dateStr} stars:>50`;
  if (options.language) query += ` language:${options.language}`;
  if (options.topic) query += ` topic:${options.topic}`;

  const limit = options.limit || 30;
  const encodedQuery = encodeURIComponent(query);
  const url = `${GITHUB_API_BASE}/search/repositories?q=${encodedQuery}&sort=stars&order=desc&per_page=${limit}`;

  try {
    const response = await githubFetch(url, token);
    const data = await response.json();
    return { ok: true, repos: data.items ? data.items.map(normalizeRepo) : [] };
  } catch (error) {
    if (
      error instanceof GitHubApiError &&
      (error.status === 403 || error.status === 429)
    ) {
      console.warn("GitHub search API rate limit hit for trending query");
      return { ok: false, rateLimited: true, resetAt: error.rateLimitReset };
    }
    throw error;
  }
}

/**
 * Search GitHub repositories by query string.
 * Supports GitHub search qualifiers like language:, stars:>, topic:, etc.
 */
export async function searchGitHubRepos(
  token: string,
  query: string,
  limit: number = 10
): Promise<RepoFetchResult> {
  const encodedQuery = encodeURIComponent(query);
  const url = `${GITHUB_API_BASE}/search/repositories?q=${encodedQuery}&sort=stars&order=desc&per_page=${limit}`;

  try {
    const response = await githubFetch(url, token);
    const data = await response.json();
    return { ok: true, repos: data.items ? data.items.map(normalizeRepo) : [] };
  } catch (error) {
    if (
      error instanceof GitHubApiError &&
      (error.status === 403 || error.status === 429)
    ) {
      console.warn("GitHub API rate limit hit during search");
      return { ok: false, rateLimited: true, resetAt: error.rateLimitReset };
    }
    throw error;
  }
}

/**
 * Fetch fork freshness data: how many commits behind/ahead of upstream.
 * Returns null if the repo has no parent or the compare API fails.
 */
export async function fetchForkFreshness(
  token: string,
  forkFullName: string
): Promise<{
  parentFullName: string;
  behindBy: number;
  aheadBy: number;
} | null> {
  try {
    // Step 1: Get parent info from the repo endpoint
    const repoRes = await githubFetch(
      `https://api.github.com/repos/${forkFullName}`,
      token
    );
    const repoData = await repoRes.json();

    if (!repoData.parent?.full_name) {
      return null; // Not actually a fork or parent deleted
    }

    const parentFullName = repoData.parent.full_name;
    const parentDefaultBranch = repoData.parent.default_branch || "main";
    const forkDefaultBranch = repoData.default_branch || "main";
    const forkOwner = forkFullName.split("/")[0];

    // Step 2: Compare upstream default branch with fork default branch
    const compareRes = await githubFetch(
      `https://api.github.com/repos/${parentFullName}/compare/${parentDefaultBranch}...${forkOwner}:${forkDefaultBranch}`,
      token
    );
    const compareData = await compareRes.json();

    return {
      parentFullName,
      behindBy: compareData.behind_by ?? 0,
      aheadBy: compareData.ahead_by ?? 0,
    };
  } catch {
    // API error (deleted parent, private repo, rate limit, etc.)
    return null;
  }
}
