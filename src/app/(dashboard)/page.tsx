import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { DashboardClient } from "./dashboard-client";
import { auth } from "@/lib/auth";
import type { RepoCardData } from "@/components/dashboard/repo-card";
import { ImportButton } from "@/components/dashboard/import-button";

export default async function DashboardPage() {
  const session = await auth();

  // If no user is logged in, show an empty state with the login prompt
  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <h1 className="text-3xl font-bold text-foreground tracking-tight" style={{ textShadow: "var(--glow-muted)" }}>
          Welcome to RepoVault
        </h1>
        <p className="text-muted-foreground max-w-md">
          Please login with your GitHub account using the button in the bottom left sidebar to get started.
        </p>
      </div>
    );
  }

  // Fetch from Prisma ORM
  const rawRepos = await prisma.repo.findMany({
    where: { userId: session.user.id },
    include: {
      repoTags: {
        include: { tag: true },
      },
    },
    orderBy: { lastActivityAt: "desc" },
  });

  // Transform to the format the frontend expects
  const transformedRepos: RepoCardData[] = rawRepos.map((repo) => ({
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

  // If the user has logged in but has no repos imported yet
  if (transformedRepos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 text-center mt-20">
        <h1 className="text-3xl font-bold text-foreground tracking-tight" style={{ textShadow: "var(--glow-muted)" }}>
          No Repositories Found
        </h1>
        <p className="text-muted-foreground max-w-md">
          Click the sync button below to import your starred and forked repositories from GitHub.
        </p>
        <ImportButton />
      </div>
    );
  }

  return (
    <Suspense fallback={<div className="text-muted-foreground text-center mt-20">Loading dashboard...</div>}>
      <DashboardClient initialRepos={transformedRepos} />
    </Suspense>
  );
}
