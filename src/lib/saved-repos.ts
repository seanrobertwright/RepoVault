import type { Prisma, Repo } from "@/generated/prisma/client";
import type { GitHubRepo } from "@/lib/github";
import { fetchFromGitHub } from "@/lib/github-client";

/**
 * A saved repo has one owner, but can be in another user's collections, projects
 * and comparisons, because `Repo.githubId` is unique. These are the only columns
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

export type PublicRepo = Pick<Repo, keyof typeof PUBLIC_REPO>;

/** The public GitHub details of a saved repo, for anyone but its owner. */
export function publicDetails(repo: PublicRepo): PublicRepo {
  const columns = Object.keys(PUBLIC_REPO) as (keyof PublicRepo)[];
  return Object.fromEntries(columns.map((column) => [column, repo[column]])) as PublicRepo;
}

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

/**
 * The ID that opens a saved repo in the viewer. The repo endpoints take a saved
 * repo's own ID only from its owner, and `github:owner/name` from anyone.
 */
export function viewerRepoId(repo: Pick<Repo, "id" | "userId" | "fullName">, userId: string): string {
  return repo.userId === userId ? repo.id : `github:${repo.fullName}`;
}

/** The owner and name in a `github:owner/name` ID. Null for any other ID. */
export function parseGithubRepoId(id: string): { owner: string; name: string } | null {
  const match = /^github:([^/\s]+)\/([^/\s]+)$/.exec(id);
  return match && { owner: match[1], name: match[2] };
}
