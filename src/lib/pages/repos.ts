import type { AllReposPageData } from "@/components/repos/all-repos-client";
import type { RepoDetailPageData } from "@/components/repos/repo-detail-page";
import { prisma } from "@/lib/prisma";
import { loadRepoCards } from "./repo-cards";

/** What the All Repos page shows for this user. */
export async function loadReposPage(userId: string): Promise<AllReposPageData> {
  return { repos: await loadRepoCards(userId) };
}

/**
 * What a saved repo's page shows: the repo, and the tags and collections the user
 * can put it in. Null when the user has no repo with this ID.
 */
export async function loadRepoDetailPage(
  userId: string,
  id: string,
): Promise<RepoDetailPageData | null> {
  const repo = await prisma.repo.findUnique({
    where: { id, userId },
    include: {
      repoTags: { where: { tag: { userId } }, include: { tag: true } },
      repoCollections: { where: { collection: { userId } }, include: { collection: true } },
    },
  });
  if (!repo) return null;

  const select = { id: true, name: true, color: true };
  const [availableTags, availableCollections] = await Promise.all([
    prisma.tag.findMany({ where: { userId }, orderBy: { name: "asc" }, select }),
    prisma.collection.findMany({ where: { userId }, orderBy: { name: "asc" }, select }),
  ]);

  return {
    repo: {
      id: repo.id,
      name: repo.name,
      owner: repo.owner,
      fullName: repo.fullName,
      description: repo.description,
      url: repo.url,
      homepage: repo.homepage,
      language: repo.language,
      stargazersCount: repo.stargazersCount,
      forksCount: repo.forksCount,
      openIssuesCount: repo.openIssuesCount,
      isArchived: repo.isArchived,
      isFork: repo.isFork,
      parentFullName: repo.parentFullName,
      behindBy: repo.behindBy,
      source: repo.source,
      lastActivityAt: repo.lastActivityAt ? repo.lastActivityAt.toISOString() : null,
      latestRelease: repo.latestRelease,
      latestReleaseAt: repo.latestReleaseAt ? repo.latestReleaseAt.toISOString() : null,
      notes: repo.notes,
      tags: repo.repoTags.map(({ tag }) => ({ id: tag.id, name: tag.name, color: tag.color })),
      collections: repo.repoCollections.map(({ collection }) => ({
        id: collection.id,
        name: collection.name,
        color: collection.color,
      })),
    },
    availableTags,
    availableCollections,
  };
}
