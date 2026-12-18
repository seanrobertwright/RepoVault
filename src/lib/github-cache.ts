/**
 * ETag-based caching layer for GitHub API requests.
 *
 * Uses conditional requests (If-None-Match) so that 304 Not Modified
 * responses don't count against the rate limit. Cached entries are
 * considered fresh for STALE_MS (5 minutes) and served without any
 * network request during that window.
 */

import { LRUCache } from "lru-cache";
import { prisma } from "@/lib/prisma";
import { userCacheKey } from "@/lib/github-cache-key";
import { fetchFromGitHub } from "@/lib/github-client";

const STALE_MS = 5 * 60 * 1000;

function parseRetryAfterSeconds(header: string | null): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    return Math.ceil(Number.parseInt(trimmed, 10) + Date.now() / 1000);
  }
  const asDate = Date.parse(trimmed);
  if (!Number.isFinite(asDate)) return null;
  return Math.ceil(asDate / 1000);
}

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
  link: string | null;
}

export interface CachedFetchResult {
  data: unknown;
  rateLimitRemaining: number;
  rateLimitReset: number;
  hasMore: boolean;
  // Raw `Link` response header (null when absent). Plan 16-04's
  // estimateCommitCount parses the `rel="last"` page number from here.
  link: string | null;
}

// ---------------------------------------------------------------------------
// In-memory cache (module-scoped — shared across requests in the same worker, so
// every key comes from userCacheKey)
// ---------------------------------------------------------------------------

const cache = new LRUCache<string, CacheEntry>({ max: 1000 });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** GitHub answered `401`, so it no longer accepts the token. */
export class GitHubUnauthorizedError extends Error {
  constructor() {
    super("GitHub request returned 401");
    this.name = "GitHubUnauthorizedError";
  }
}

export class GitHubCacheError extends Error {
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

// ---------------------------------------------------------------------------
// Main fetch function
// ---------------------------------------------------------------------------

export async function cachedGitHubFetch(
  url: string,
  token: string,
  userId: string
): Promise<CachedFetchResult> {
  const key = userCacheKey(userId, url);
  const entry = cache.get(key);

  // Fresh cache hit — return immediately without network request
  if (entry && Date.now() - entry.fetchedAt < STALE_MS) {
    return {
      data: entry.data,
      rateLimitRemaining: entry.rateLimitRemaining,
      rateLimitReset: entry.rateLimitReset,
      hasMore: entry.hasMore,
      link: entry.link,
    };
  }

  // SQLite fallback (if no in-memory hit)
  if (!entry) {
    const sqliteEntry = await checkSqliteCache(key, userId);
    if (sqliteEntry && Date.now() - sqliteEntry.fetchedAt < STALE_MS) {
      return {
        data: sqliteEntry.data,
        rateLimitRemaining: sqliteEntry.rateLimitRemaining,
        rateLimitReset: sqliteEntry.rateLimitReset,
        hasMore: sqliteEntry.hasMore,
        link: sqliteEntry.link,
      };
    }
  }

  // Build request headers (conditional if we have an ETag)
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(entry?.etag ? { "If-None-Match": entry.etag } : {}),
  };

  const response = await fetchFromGitHub(url, { headers });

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
    writeSqliteCache(key, entry, userId);
    return {
      data: entry.data,
      rateLimitRemaining: entry.rateLimitRemaining,
      rateLimitReset: entry.rateLimitReset,
      hasMore: entry.hasMore,
      link: entry.link,
    };
  }

  // 404 — propagate so callers can handle missing repos
  if (response.status === 404) {
    throw new GitHubCacheError("Not found", 404);
  }

  // 401 — throw the typed error so the classifier's withGitHubToken
  // (classifier/github-token.ts) refreshes the access token and retries.
  if (response.status === 401) {
    throw new GitHubUnauthorizedError();
  }

  // 403 with exhausted rate limit
  if (response.status === 403 && rateLimitRemaining === 0) {
    throw new GitHubCacheError(
      "GitHub API rate limit exceeded",
      429,
      rateLimitReset
    );
  }

  // Bare 429 / secondary limits may send Retry-After instead of remaining=0.
  // Normalize them into the same retryable cache error so queueFetch can pause
  // the shared queue and re-enqueue once (FOUND-04).
  if (response.status === 429 || response.status === 403) {
    const retryAfterReset = parseRetryAfterSeconds(
      response.headers.get("retry-after")
    );
    if (response.status === 429 || retryAfterReset !== null) {
      throw new GitHubCacheError(
        "GitHub API rate limit exceeded",
        429,
        retryAfterReset ?? rateLimitReset
      );
    }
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

  const fresh: CacheEntry = {
    etag,
    data,
    fetchedAt: Date.now(),
    rateLimitRemaining,
    rateLimitReset,
    hasMore,
    link: linkHeader,
  };
  cache.set(key, fresh);
  writeSqliteCache(key, fresh, userId);

  return { data, rateLimitRemaining, rateLimitReset, hasMore, link: linkHeader };
}

// ---------------------------------------------------------------------------
// SQLite persistent cache helpers
// ---------------------------------------------------------------------------

async function checkSqliteCache(
  key: string,
  userId: string
): Promise<CacheEntry | null> {
  try {
    const row = await prisma.githubCache.findUnique({
      where: { url: key, userId },
    });
    if (!row || row.expiresAt < new Date()) return null;
    const entry: CacheEntry = {
      etag: row.etag ?? "",
      data: JSON.parse(row.data),
      fetchedAt: row.fetchedAt.getTime(),
      // FOUND-01: rehydrate the REAL persisted pagination + rate-limit fields.
      // Previously hardcoded (-1/0/false/null), which truncated a resumed sync
      // to page 1 and "completed" a 100-commit graph after a process restart.
      rateLimitRemaining: row.rateLimitRemaining,
      rateLimitReset: row.rateLimitReset,
      hasMore: row.hasMore,
      link: row.link,
    };
    cache.set(key, entry);
    return entry;
  } catch {
    return null;
  }
}

function writeSqliteCache(key: string, entry: CacheEntry, userId: string): void {
  const expiresAt = new Date(entry.fetchedAt + STALE_MS * 4);
  prisma.githubCache.upsert({
    where: { url: key, userId },
    create: {
      url: key,
      etag: entry.etag || null,
      data: JSON.stringify(entry.data),
      userId,
      fetchedAt: new Date(entry.fetchedAt),
      expiresAt,
      // FOUND-01: persist pagination + rate-limit so a cold restart rehydrates
      // the real cursor state instead of the old hardcoded sentinels.
      hasMore: entry.hasMore,
      link: entry.link,
      rateLimitRemaining: entry.rateLimitRemaining,
      rateLimitReset: entry.rateLimitReset,
    },
    update: {
      etag: entry.etag || null,
      data: JSON.stringify(entry.data),
      fetchedAt: new Date(entry.fetchedAt),
      expiresAt,
      hasMore: entry.hasMore,
      link: entry.link,
      rateLimitRemaining: entry.rateLimitRemaining,
      rateLimitReset: entry.rateLimitReset,
    },
  }).catch(() => {});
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
