import type { RepoCardData } from "@/components/dashboard/repo-card";
import { prisma } from "@/lib/prisma";

/** A card for each of the user's saved repos, most recent activity first. */
export async function loadRepoCards(userId: string): Promise<RepoCardData[]> {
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

  return repos.map((repo) => ({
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
  }));
}
