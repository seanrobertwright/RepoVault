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
    savedComparisons: comparisons.map((comparison) => {
      const repoIds = JSON.parse(comparison.repoIds) as string[];
      return {
        id: comparison.id,
        title: comparison.title,
        repoIds,
        // A saved comparison can name repos that are not, or no longer, the user's.
        repos: repos
          .filter(({ id }) => repoIds.includes(id))
          .map(({ id, name, owner, fullName }) => ({ id, name, owner, fullName })),
        createdAt: comparison.createdAt.toISOString(),
      };
    }),
    dataAsOf:
      repos.length > 0
        ? new Date(Math.max(...repos.map((repo) => repo.updatedAt.getTime()))).toISOString()
        : null,
  };
}
