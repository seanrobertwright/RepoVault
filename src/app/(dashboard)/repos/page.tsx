import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import type { RepoCardData } from "@/components/dashboard/repo-card";
import { AllReposClient } from "./all-repos-client";

export default async function AllReposPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <p className="text-muted-foreground">Please login to view your repositories.</p>
      </div>
    );
  }

  const rawRepos = await prisma.repo.findMany({
    where: { userId: session.user.id },
    include: {
      repoTags: {
        where: { tag: { userId: session.user.id } },
        include: { tag: true },
      },
    },
    orderBy: { lastActivityAt: "desc" },
  });

  const repos: RepoCardData[] = rawRepos.map((repo) => ({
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

  return <AllReposClient repos={repos} />;
}
