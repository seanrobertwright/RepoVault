import type { Prisma, Repo } from "@/generated/prisma/client";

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

/** A repo as GitHub's REST API describes it. Only the fields that are saved. */
export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  owner?: { login: string };
  description: string | null;
  html_url: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
}

/**
 * The repo at this GitHub API address, as the user's own token sees it. Null when
 * GitHub doesn't show it to them, or can't be reached.
 */
export async function fetchVisibleRepo(url: string, token: string | null): Promise<GitHubRepo | null> {
  try {
    const response = await fetch(url, {
      headers: token ? { Authorization: `token ${token}` } : {},
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? ((await response.json()) as GitHubRepo) : null;
  } catch {
    return null;
  }
}

/** The ID that the repo endpoints take for any repo on GitHub, whether anyone saved it or not. */
export function githubRepoId(repo: Pick<Repo, "fullName">): string {
  return `github:${repo.fullName}`;
}
