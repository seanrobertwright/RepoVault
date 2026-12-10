import { prisma } from "@/lib/prisma";
import type { DashboardPageData } from "@/components/dashboard/dashboard-home";

/** What the dashboard shows for this user: their saved repos, most recent activity first. */
export async function loadDashboardPage(userId: string): Promise<DashboardPageData> {
  const repos = await prisma.repo.findMany({
    where: { userId },
    include: {
      repoTags: {
        where: { tag: { userId } },
        include: { tag: true },
      },
    },
    orderBy: { lastActivityAt: "desc" },
  });

  return {
    initialRepos: repos.map((repo) => ({
      id: repo.id,
      name: repo.name,
      owner: repo.owner,
      fullName: repo.fullName,
      description: repo.description,
      language: repo.language,
      stargazersCount: repo.stargazersCount,
      forksCount: repo.forksCount,
      source: repo.source,
      isFork: repo.isFork,
      parentFullName: repo.parentFullName,
      behindBy: repo.behindBy,
      aheadBy: repo.aheadBy,
      forkCheckedAt: repo.forkCheckedAt ? repo.forkCheckedAt.toISOString() : null,
      lastActivityAt: repo.lastActivityAt ? repo.lastActivityAt.toISOString() : null,
      latestRelease: repo.latestRelease,
      url: repo.url,
      tags: repo.repoTags.map(({ tag }) => ({
        id: tag.id,
        name: tag.name,
        color: tag.color,
      })),
    })),
  };
}
