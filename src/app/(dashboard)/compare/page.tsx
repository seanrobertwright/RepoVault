import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { CompareClient } from "./compare-client";

export interface CompareRepoData {
  id: string;
  name: string;
  owner: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  openIssuesCount: number;
  isArchived: boolean;
  isFork: boolean;
  source: string;
  url: string;
  homepage: string | null;
  lastActivityAt: string | null;
  latestRelease: string | null;
  latestReleaseAt: string | null;
  createdAt: string;
}

export interface SavedComparison {
  id: string;
  title: string | null;
  repoIds: string[];
  repos: { id: string; name: string; owner: string; fullName: string }[];
  createdAt: string;
}

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ repos?: string; add?: string }>;
}) {
  const params = await searchParams;
  const addRepo = params.add || null;
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <h1
          className="text-3xl font-bold text-primary tracking-tight"
          style={{ textShadow: "0 0 12px oklch(from var(--primary) l c h / 0.4)" }}
        >
          Repo Comparison
        </h1>
        <p className="text-muted-foreground max-w-md">
          Please login with your GitHub account to compare repositories.
        </p>
      </div>
    );
  }

  // Fetch all user repos for selection
  const rawRepos = await prisma.repo.findMany({
    where: { userId: session.user.id },
    orderBy: { stargazersCount: "desc" },
  });

  const dataAsOf = rawRepos.length > 0
    ? new Date(Math.max(...rawRepos.map(r => r.updatedAt.getTime()))).toISOString()
    : null;

  const repos: CompareRepoData[] = rawRepos.map((repo) => ({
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
    lastActivityAt: repo.lastActivityAt
      ? repo.lastActivityAt.toISOString()
      : null,
    latestRelease: repo.latestRelease,
    latestReleaseAt: repo.latestReleaseAt
      ? repo.latestReleaseAt.toISOString()
      : null,
    createdAt: repo.createdAt.toISOString(),
  }));

  // Fetch saved comparisons
  const rawComparisons = await prisma.comparison.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const savedComparisons: SavedComparison[] = await Promise.all(
    rawComparisons.map(async (c) => {
      const repoIds = JSON.parse(c.repoIds) as string[];
      const compRepos = await prisma.repo.findMany({
        where: { id: { in: repoIds } },
        select: { id: true, name: true, owner: true, fullName: true },
      });
      return {
        id: c.id,
        title: c.title,
        repoIds,
        repos: compRepos,
        createdAt: c.createdAt.toISOString(),
      };
    })
  );

  // Check if addRepo matches an existing Prisma repo by fullName
  const existingMatch = addRepo
    ? repos.find((r) => r.fullName === addRepo)
    : null;

  if (repos.length === 0 && !addRepo) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <h1
          className="text-3xl font-bold text-primary tracking-tight"
          style={{ textShadow: "0 0 12px oklch(from var(--primary) l c h / 0.4)" }}
        >
          No Repositories Found
        </h1>
        <p className="text-muted-foreground max-w-md">
          Import some repositories first before comparing them.
        </p>
      </div>
    );
  }

  return (
    <CompareClient
      allRepos={repos}
      savedComparisons={savedComparisons}
      dataAsOf={dataAsOf}
      addRepo={addRepo}
      addRepoExistingId={existingMatch?.id || null}
    />
  );
}
