import type { CollectionDetailPageData } from "@/components/collections/collection-detail-client";
import type { CollectionsPageData } from "@/components/collections/collections-client";
import { prisma } from "@/lib/prisma";

/** What the collection list shows for this user, the last updated collection first. */
export async function loadCollectionsPage(userId: string): Promise<CollectionsPageData> {
  const collections = await prisma.collection.findMany({
    where: { userId },
    include: { _count: { select: { repoCollections: { where: { repo: { userId } } } } } },
    orderBy: { updatedAt: "desc" },
  });

  return {
    initialCollections: collections.map((collection) => ({
      id: collection.id,
      name: collection.name,
      description: collection.description,
      icon: collection.icon,
      color: collection.color,
      repoCount: collection._count.repoCollections,
    })),
  };
}

/**
 * What a collection's page shows. Null when the user has no collection with this ID.
 * Repos of another user are left out: the API that adds repos does not check whose
 * they are.
 */
export async function loadCollectionDetailPage(
  userId: string,
  id: string,
): Promise<CollectionDetailPageData | null> {
  const collection = await prisma.collection.findUnique({
    where: { id, userId },
    include: {
      repoCollections: {
        where: { repo: { userId } },
        include: {
          repo: {
            include: { repoTags: { where: { tag: { userId } }, include: { tag: true } } },
          },
        },
      },
    },
  });
  if (!collection) return null;

  const repos = collection.repoCollections.map(({ repo }) => ({
    id: repo.id,
    name: repo.name,
    owner: repo.owner,
    fullName: repo.fullName,
    description: repo.description,
    language: repo.language,
    stargazersCount: repo.stargazersCount,
    forksCount: repo.forksCount,
    source: repo.source,
    lastActivityAt: repo.lastActivityAt ? repo.lastActivityAt.toISOString() : null,
    latestRelease: repo.latestRelease,
    url: repo.url,
    topics: repo.topics,
    tags: repo.repoTags.map(({ tag }) => ({ id: tag.id, name: tag.name, color: tag.color })),
  }));

  return {
    collectionId: collection.id,
    collection: {
      name: collection.name,
      description: collection.description,
      color: collection.color,
      icon: collection.icon,
      repoCount: repos.length,
      updatedAt: collection.updatedAt.toISOString(),
    },
    repos,
  };
}
