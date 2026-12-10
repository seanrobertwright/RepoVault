/**
 * Key of one user's entry in the GitHub response caches (the in-memory maps and
 * the `GithubCache` table). The user is part of the key because the same URL or
 * query can return private data to one user and nothing to another.
 */
export function userCacheKey(userId: string, request: string): string {
  return `user:${userId}:${request}`;
}
