import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { RepoDetailPanel } from "@/components/repos/repo-detail-panel";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function RepoDetailPage({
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
  const rawRepo = await prisma.repo.findUnique({
    where: { 
      id,
      userId: session.user.id
    },
    include: {
      // Other users can have this repo in their collections too.
      repoTags: {
        where: { tag: { userId: session.user.id } },
        include: { tag: true },
      },
      repoCollections: {
        where: { collection: { userId: session.user.id } },
        include: { collection: true },
      }
    },
  });

  if (!rawRepo) {
    return notFound();
  }

  // Fetch available tags globally for the tags manager
  const availableTagsRaw = await prisma.tag.findMany({
    where: { userId: session.user.id },
    orderBy: { name: 'asc' }
  });

  const availableTags = availableTagsRaw.map(t => ({
    id: t.id,
    name: t.name,
    color: t.color
  }));

  // Fetch available collections globally
  const availableCollectionsRaw = await prisma.collection.findMany({
    where: { userId: session.user.id },
    orderBy: { name: 'asc' }
  });

  const availableCollections = availableCollectionsRaw.map(c => ({
    id: c.id,
    name: c.name,
    color: c.color
  }));

  // Transform repo to the format the frontend expects
  const repo = {
    id: rawRepo.id,
    name: rawRepo.name,
    owner: rawRepo.owner,
    fullName: rawRepo.fullName,
    description: rawRepo.description,
    url: rawRepo.url,
    homepage: rawRepo.homepage,
    language: rawRepo.language,
    stargazersCount: rawRepo.stargazersCount,
    forksCount: rawRepo.forksCount,
    openIssuesCount: rawRepo.openIssuesCount,
    isArchived: rawRepo.isArchived,
    isFork: rawRepo.isFork,
    parentFullName: rawRepo.parentFullName ?? null,
    behindBy: rawRepo.behindBy ?? null,
    source: rawRepo.source,
    lastActivityAt: rawRepo.lastActivityAt ? rawRepo.lastActivityAt.toISOString() : null,
    latestRelease: rawRepo.latestRelease,
    latestReleaseAt: rawRepo.latestReleaseAt ? rawRepo.latestReleaseAt.toISOString() : null,
    notes: rawRepo.notes,
    tags: rawRepo.repoTags.map(({ tag }) => ({
      id: tag.id,
      name: tag.name,
      color: tag.color,
    })),
    collections: rawRepo.repoCollections.map(({ collection }) => ({
      id: collection.id,
      name: collection.name,
      color: collection.color,
    })),
  };

  return (
    <div className="flex flex-col gap-6 max-w-4xl border border-transparent">
      {/* Back link */}
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors w-fit"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </Link>

      <RepoDetailPanel
        repo={repo}
        availableTags={availableTags}
        availableCollections={availableCollections}
      />
    </div>
  );
}
