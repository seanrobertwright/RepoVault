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
