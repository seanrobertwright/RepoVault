import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { githubRepoId } from "@/lib/saved-repos";
import { CollectionDetailClient } from "./collection-detail-client";

export default async function CollectionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return notFound();
  }

  const { id } = await params;

  // Fetch from Prisma ORM
  const collection = await prisma.collection.findUnique({
    where: {
      id,
      userId: session.user.id
    },
    include: {
      repoCollections: {
        include: {
          repo: {
            include: {
              repoTags: {
                where: { tag: { userId: session.user.id } },
                include: { tag: true },
              },
            },
          },
        },
      },
    },
  });

  if (!collection) {
    return notFound();
  }

  // Transform to RepoCardData format. Of another user's repo, only send what GitHub shows.
  const userId = session.user.id;
  const repos = collection.repoCollections.map(({ repo }) => ({
    id: repo.id,
    name: repo.name,
    owner: repo.owner,
    fullName: repo.fullName,
    description: repo.description,
    language: repo.language,
    stargazersCount: repo.stargazersCount,
    forksCount: repo.forksCount,
    source: repo.userId === userId ? repo.source : "manual",
    viewerId: repo.userId === userId ? repo.id : githubRepoId(repo),
    lastActivityAt: repo.lastActivityAt ? repo.lastActivityAt.toISOString() : null,
    latestRelease: repo.latestRelease,
    url: repo.url,
    topics: repo.topics,
    tags:
      repo.userId === userId
        ? repo.repoTags.map(({ tag }) => ({
            id: tag.id,
            name: tag.name,
            color: tag.color,
          }))
        : [],
  }));

  return (
    <CollectionDetailClient
      collectionId={id}
      collection={{
        name: collection.name,
        description: collection.description,
        color: collection.color,
        icon: collection.icon,
        repoCount: repos.length,
        updatedAt: collection.updatedAt.toISOString(),
      }}
      repos={repos}
    />
  );
}
