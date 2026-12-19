import type { Prisma } from "@/generated/prisma/client";
import type { GitHubRepo } from "@/lib/github";
import { fetchFromGitHub } from "@/lib/github-client";

/**
 * A saved repo has one owner, but can be in another user's collections, projects
 * and comparisons, put there while a GitHub repo could be saved only once on the whole
 * instance. Each user now saves their own entry. These are the only columns
 * that another user may see: what GitHub itself shows. The rest is the owner's,
 * such as their notes and how they came to save it. A new column stays private
 * until it is added here.
 */
export const PUBLIC_REPO = {
  id: true,
  githubId: true,
  fullName: true,
  name: true,
  owner: true,
  description: true,
  url: true,
  homepage: true,
  language: true,
  stargazersCount: true,
  forksCount: true,
  openIssuesCount: true,
  isArchived: true,
  isFork: true,
  parentFullName: true,
  lastActivityAt: true,
  latestRelease: true,
  latestReleaseAt: true,
  topics: true,
} as const satisfies Prisma.RepoSelect;

/**
 * The repo at this GitHub API address, as the user's own token sees it. Null when
 * GitHub doesn't show it to them, or can't be reached.
 */
export async function fetchVisibleRepo(url: string, token: string | null): Promise<GitHubRepo | null> {
  try {
    const response = await fetchFromGitHub(url, {
      headers: token ? { Authorization: `token ${token}` } : {},
    });
    return response.ok ? ((await response.json()) as GitHubRepo) : null;
  } catch {
    return null;
  }
}

/** The owner and name in a `github:owner/name` ID. Null for any other ID. */
export function parseGithubRepoId(id: string): { owner: string; name: string } | null {
  const match = /^github:([^/\s]+)\/([^/\s]+)$/.exec(id);
  return match && { owner: match[1], name: match[2] };
}
