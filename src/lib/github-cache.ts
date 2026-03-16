/**
 * ETag-based caching layer for GitHub API requests.
 *
 * Uses conditional requests (If-None-Match) so that 304 Not Modified
 * responses don't count against the rate limit. Cached entries are
 * considered fresh for STALE_MS (5 minutes) and served without any
 * network request during that window.
 */

const STALE_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CacheEntry {
  etag: string;
  data: unknown;
  fetchedAt: number;
  rateLimitRemaining: number;
  rateLimitReset: number;
  hasMore: boolean;
}

export interface CachedFetchResult {
  data: unknown;
  rateLimitRemaining: number;
  rateLimitReset: number;
  hasMore: boolean;
}

// ---------------------------------------------------------------------------
// In-memory cache (module-scoped — shared across requests in the same worker)
// ---------------------------------------------------------------------------

const cache = new Map<string, CacheEntry>();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

class GitHubCacheError extends Error {
  constructor(
    message: string,
    public status: number,
    public rateLimitReset?: number
  ) {
    super(message);
    this.name = "GitHubCacheError";
  }
}

function hasNextPage(linkHeader: string | null): boolean {
  if (!linkHeader) return false;
  return linkHeader.includes('rel="next"');
}

function evictOldest(): void {
  let oldestKey: string | null = null;
  let oldestTime = Infinity;
  cache.forEach((entry, key) => {
    if (entry.fetchedAt < oldestTime) {
      oldestTime = entry.fetchedAt;
      oldestKey = key;
    }
  });
  if (oldestKey) {
    cache.delete(oldestKey);
  }
}

// ---------------------------------------------------------------------------
// Main fetch function
// ---------------------------------------------------------------------------

export async function cachedGitHubFetch(
  url: string,
  token: string
): Promise<CachedFetchResult> {
  const entry = cache.get(url);

  // Fresh cache hit — return immediately without network request
  if (entry && Date.now() - entry.fetchedAt < STALE_MS) {
    return {
      data: entry.data,
      rateLimitRemaining: entry.rateLimitRemaining,
      rateLimitReset: entry.rateLimitReset,
      hasMore: entry.hasMore,
    };
  }

  // Build request headers (conditional if we have an ETag)
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(entry?.etag ? { "If-None-Match": entry.etag } : {}),
  };

  const response = await fetch(url, { headers });

  const rateLimitRemaining = parseInt(
    response.headers.get("x-ratelimit-remaining") ?? "-1",
    10
  );
  const rateLimitReset = parseInt(
    response.headers.get("x-ratelimit-reset") ?? "0",
    10
  );

  // 304 Not Modified — refresh the cached entry's timestamp
  if (response.status === 304 && entry) {
    entry.fetchedAt = Date.now();
    entry.rateLimitRemaining = rateLimitRemaining;
    entry.rateLimitReset = rateLimitReset;
    return {
      data: entry.data,
      rateLimitRemaining: entry.rateLimitRemaining,
      rateLimitReset: entry.rateLimitReset,
      hasMore: entry.hasMore,
    };
  }

  // 404 — propagate so callers can handle missing repos
  if (response.status === 404) {
    throw new GitHubCacheError("Not found", 404);
  }

  // 403 with exhausted rate limit
  if (response.status === 403 && rateLimitRemaining === 0) {
    throw new GitHubCacheError(
      "GitHub API rate limit exceeded",
      429,
      rateLimitReset
    );
  }

  // Other errors
  if (!response.ok) {
    throw new GitHubCacheError(
      `GitHub API error: ${response.status} ${response.statusText}`,
      response.status
    );
  }

  // 200 — parse and cache
  const data: unknown = await response.json();
  const etag = response.headers.get("etag") ?? "";
  const linkHeader = response.headers.get("link");
  const hasMore = hasNextPage(linkHeader);

  // Evict oldest entry if at capacity
  if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(url)) {
    evictOldest();
  }

  cache.set(url, {
    etag,
    data,
    fetchedAt: Date.now(),
    rateLimitRemaining,
    rateLimitReset,
    hasMore,
  });

  return { data, rateLimitRemaining, rateLimitReset, hasMore };
}

// ---------------------------------------------------------------------------
// Rate-limit info helper
// ---------------------------------------------------------------------------

/**
 * Returns the lowest rateLimitRemaining seen across all cache entries,
 * useful for proactive rate-limit warnings in the UI.
 */
export function getRateLimitInfo(): {
  remaining: number;
  reset: number;
} | null {
  let lowestRemaining = Infinity;
  let lowestReset = 0;
  let found = false;
  cache.forEach((entry) => {
    if (entry.rateLimitRemaining < lowestRemaining) {
      lowestRemaining = entry.rateLimitRemaining;
      lowestReset = entry.rateLimitReset;
      found = true;
    }
  });
  if (!found) return null;
  return {
    remaining: lowestRemaining,
    reset: lowestReset,
  };
}
