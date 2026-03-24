import { prisma } from "@/lib/prisma";
import { syncRepoTopicsAsTags } from "@/lib/sync-tags";
import type { NormalizedRepo } from "@/lib/github";
import type { SessionWithToken } from "@/lib/auth";

export async function importRepos(
  session: SessionWithToken,
  fetchFn: (token: string) => Promise<NormalizedRepo[]>,
  source: "star" | "own" | "fork",
): Promise<{ created: number; updated: number; tagsCreated: number }> {
  const repos = await fetchFn(session.accessToken!);

  let created = 0;
  let updated = 0;
  let tagsCreated = 0;

  for (const repo of repos) {
    const existing = await prisma.repo.findUnique({
      where: { githubId: repo.githubId },
    });

    let repoId: string;

    if (existing) {
      await prisma.repo.update({
        where: { id: existing.id },
        data: {
          name: repo.name,
          fullName: repo.fullName,
          owner: repo.owner,
          description: repo.description,
          url: repo.url,
          homepage: repo.homepage,
          language: repo.language,
          stargazersCount: repo.stargazersCount,
          forksCount: repo.forksCount,
          openIssuesCount: repo.openIssuesCount,
          isArchived: repo.isArchived,
          isFork: repo.isFork,
          lastActivityAt: repo.lastActivityAt,
          source,
        },
      });
      repoId = existing.id;
      updated++;
    } else {
      const createdRepo = await prisma.repo.create({
        data: {
          githubId: repo.githubId,
          fullName: repo.fullName,
          name: repo.name,
          owner: repo.owner,
          description: repo.description,
          url: repo.url,
          homepage: repo.homepage,
          language: repo.language,
          stargazersCount: repo.stargazersCount,
          forksCount: repo.forksCount,
          openIssuesCount: repo.openIssuesCount,
          isArchived: repo.isArchived,
          isFork: repo.isFork,
          lastActivityAt: repo.lastActivityAt,
          source,
          userId: session.user.id,
        },
      });
      repoId = createdRepo.id;
      created++;
    }

    if (repo.topics.length > 0) {
      tagsCreated += await syncRepoTopicsAsTags(repoId, repo.topics, session.user.id);
    }
  }

  return { created, updated, tagsCreated };
}
