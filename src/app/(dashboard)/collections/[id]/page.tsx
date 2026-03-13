import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FolderOpen } from "lucide-react";
import { RepoGrid } from "@/components/dashboard/repo-grid";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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

  // Transform to RepoCardData format
  const repos = collection.repoCollections.map(({ repo }) => ({
    id: repo.id,
    name: repo.name,
    owner: repo.owner,
    fullName: repo.fullName,
    description: repo.description,
    language: repo.language,
    stargazersCount: repo.stargazersCount,
    forksCount: repo.forksCount,
    source: repo.source as "star" | "fork",
    lastActivityAt: repo.lastActivityAt ? repo.lastActivityAt.toISOString() : null,
    latestRelease: repo.latestRelease,
    url: repo.url,
    tags: repo.repoTags.map(({ tag }) => ({
      id: tag.id,
      name: tag.name,
      color: tag.color,
    })),
  }));

  return (
    <div className="flex flex-col gap-6">
      {/* Back link */}
      <Link
        href="/collections"
        className="inline-flex items-center gap-1.5 text-sm text-[#8888aa] hover:text-[#00f0ff] transition-colors w-fit"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Collections
      </Link>

      {/* Header */}
      <div className="flex items-center gap-4">
        <div
          className="flex items-center justify-center w-14 h-14 rounded-xl shrink-0"
          style={{ backgroundColor: `${collection.color}15` }}
        >
          {collection.icon ? (
            <span className="text-2xl">{collection.icon}</span>
          ) : (
            <FolderOpen
              className="w-7 h-7"
              style={{
                color: collection.color,
                filter: `drop-shadow(0 0 6px ${collection.color}80)`,
              }}
            />
          )}
        </div>
        <div>
          <h1
            className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
            style={{ textShadow: `0 0 20px ${collection.color}40` }}
          >
            {collection.name}
          </h1>
          {collection.description && (
            <p className="text-sm text-[#8888aa] mt-1">
              {collection.description}
            </p>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="flex items-center gap-4 text-sm text-[#8888aa]">
        <span>
          <span className="text-[#e0e0ff] font-semibold">{repos.length}</span>{" "}
          {repos.length === 1 ? "repository" : "repositories"}
        </span>
        <span className="text-[#ff2d95]/30">|</span>
        <span>
          ID: <span className="font-mono text-xs text-[#8888aa]/60">{id}</span>
        </span>
      </div>

      {/* Repos */}
      {repos.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center bg-[#16162a] border border-[#ff2d95]/20 rounded-xl">
          <div className="w-16 h-16 mb-4 rounded-full bg-[#1e1e36] flex items-center justify-center text-2xl">
            📭
          </div>
          <h3 className="text-[#e0e0ff] font-semibold text-lg mb-1">
            Empty Collection
          </h3>
          <p className="text-[#8888aa] text-sm max-w-xs">
            You haven't added any repositories to this collection yet. Head over to a repository to add it to a collection!
          </p>
        </div>
      ) : (
        <RepoGrid repos={repos} />
      )}
    </div>
  );
}
