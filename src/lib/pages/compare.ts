import type { ComparePageData } from "@/components/compare/types";
import { prisma } from "@/lib/prisma";

/**
 * What the compare page shows for this user: their saved repos, most stars first,
 * and their ten newest saved comparisons.
 */
export async function loadComparePage(userId: string): Promise<ComparePageData> {
  const [repos, comparisons] = await Promise.all([
    prisma.repo.findMany({ where: { userId }, orderBy: { stargazersCount: "desc" } }),
    prisma.comparison.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const saved = comparisons.map((comparison) => ({
    ...comparison,
    repoIds: JSON.parse(comparison.repoIds) as string[],
  }));
  // An older comparison can name another user's repo. Only send what GitHub shows of it.
  const named = await prisma.repo.findMany({
    where: { id: { in: saved.flatMap(({ repoIds }) => repoIds) } },
    select: { id: true, name: true, owner: true, fullName: true },
    orderBy: { stargazersCount: "desc" },
  });

  return {
    allRepos: repos.map((repo) => ({
      id: repo.id,
      name: repo.name,
      owner: repo.owner,
      fullName: repo.fullName,
      description: repo.description,
      language: repo.language,
      stargazersCount: repo.stargazersCount,
      forksCount: repo.forksCount,
      openIssuesCount: repo.openIssuesCount,
      isArchived: repo.isArchived,
      isFork: repo.isFork,
      source: repo.source,
      url: repo.url,
      homepage: repo.homepage,
      lastActivityAt: repo.lastActivityAt ? repo.lastActivityAt.toISOString() : null,
      latestRelease: repo.latestRelease,
      latestReleaseAt: repo.latestReleaseAt ? repo.latestReleaseAt.toISOString() : null,
      createdAt: repo.createdAt.toISOString(),
    })),
    savedComparisons: saved.map(({ id, title, repoIds, createdAt }) => ({
      id,
      title,
      repoIds,
      repos: named.filter((repo) => repoIds.includes(repo.id)),
      createdAt: createdAt.toISOString(),
    })),
    dataAsOf:
      repos.length > 0
        ? new Date(Math.max(...repos.map((repo) => repo.updatedAt.getTime()))).toISOString()
        : null,
  };
}
