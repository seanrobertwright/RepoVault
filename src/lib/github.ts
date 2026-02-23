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
}

export interface NormalizedRelease {
  tagName: string;
  name: string | null;
  publishedAt: Date | null;
  url: string;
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
async function githubFetch(
  url: string,
  token: string
): Promise<Response> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.v3+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });

  if (!response.ok) {
    const rateLimitReset = response.headers.get("x-ratelimit-reset");
    const resetTimestamp = rateLimitReset ? parseInt(rateLimitReset, 10) : undefined;

    if (response.status === 403) {
      const remaining = response.headers.get("x-ratelimit-remaining");
      if (remaining === "0") {
        const resetDate = resetTimestamp
          ? new Date(resetTimestamp * 1000).toISOString()
          : "unknown";
        throw new GitHubApiError(
          `GitHub API rate limit exceeded. Resets at ${resetDate}`,
          403,
          resetTimestamp
        );
      }
    }

    throw new GitHubApiError(
      `GitHub API error: ${response.status} ${response.statusText}`,
      response.status,
      resetTimestamp
    );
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
