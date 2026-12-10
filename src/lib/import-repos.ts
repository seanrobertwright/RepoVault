import { prisma } from "@/lib/prisma";
import { syncRepoTopicsAsTags } from "@/lib/sync-tags";
import type { NormalizedRepo } from "@/lib/github";
import { fetchForkFreshness } from "@/lib/github";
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

    // Each GitHub repo has one entry. When another user saved it first, theirs
    // stays as it is.
    if (existing && existing.userId !== session.user.id) continue;

    let repoId: string;

    if (existing) {
      await prisma.repo.update({
        where: { id: existing.id, userId: session.user.id },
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

    // Check fork freshness for fork repos
    if (source === "fork" && repo.isFork) {
      try {
        const freshness = await fetchForkFreshness(session.accessToken!, repo.fullName);
        await prisma.repo.update({
          where: { id: repoId, userId: session.user.id },
          data: {
            parentFullName: freshness?.parentFullName ?? null,
            behindBy: freshness?.behindBy ?? null,
            aheadBy: freshness?.aheadBy ?? null,
            forkCheckedAt: new Date(),
          },
        });
      } catch {
        // Non-fatal: update timestamp so we don't retry immediately
        await prisma.repo.update({
          where: { id: repoId, userId: session.user.id },
          data: { forkCheckedAt: new Date() },
        });
      }
    }
  }

  return { created, updated, tagsCreated };
}
