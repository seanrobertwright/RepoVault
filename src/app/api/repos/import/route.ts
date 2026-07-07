import { NextResponse } from "next/server";
import { auth, getGitHubAccessToken } from "@/lib/auth";
import type { SessionWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchStarredRepos, fetchForkedRepos, fetchOwnedRepos } from "@/lib/github";
import type { NormalizedRepo } from "@/lib/github";
import { syncRepoTopicsAsTags } from "@/lib/sync-tags";
import { logger } from "@/lib/logger";

export async function POST() {
  const session = (await auth()) as SessionWithToken | null;

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const accessToken = await getGitHubAccessToken(session.user.id);
  if (!accessToken) {
    return NextResponse.json(
      { error: "No GitHub access token found. Please re-authenticate." },
      { status: 401 }
    );
  }

  try {
    // Fetch owned, starred, and forked repos in parallel
    const [owned, starred, forked] = await Promise.all([
      fetchOwnedRepos(accessToken),
      fetchStarredRepos(accessToken),
      fetchForkedRepos(accessToken),
    ]);

    // Deduplicate: a repo might appear in multiple lists
    const repoMap = new Map<number, NormalizedRepo & { source: string }>();

    for (const repo of owned) {
      repoMap.set(repo.githubId, { ...repo, source: "own" });
    }

    for (const repo of starred) {
      if (repoMap.has(repo.githubId)) continue;
      repoMap.set(repo.githubId, { ...repo, source: "star" });
    }

    for (const repo of forked) {
      if (repoMap.has(repo.githubId)) continue;
      repoMap.set(repo.githubId, { ...repo, source: "fork" });
    }

    const allRepos = Array.from(repoMap.values());

    // Upsert each repo into the database
    let imported = 0;
    let updated = 0;
    let tagsCreated = 0;

    for (const repo of allRepos) {
      const existing = await prisma.repo.findUnique({
        where: { githubId: repo.githubId },
        select: { id: true },
      });

      const upserted = await prisma.repo.upsert({
        where: { githubId: repo.githubId },
        create: {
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
          source: repo.source,
          lastActivityAt: repo.lastActivityAt,
          userId: session.user.id,
        },
        update: {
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
        },
      });

      if (existing) {
        updated++;
      } else {
        imported++;
      }

      // Sync GitHub topics as tags
      if (repo.topics.length > 0) {
        tagsCreated += await syncRepoTopicsAsTags(upserted.id, repo.topics, session.user.id);
      }
    }

    return NextResponse.json({
      success: true,
      imported,
      updated,
      tagsCreated,
      total: allRepos.length,
      owned: owned.length,
      starred: starred.length,
      forked: forked.length,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown error occurred";

    logger.error("route_error", {
      route: "POST /api/repos/import",
      error: message,
      stack: error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : undefined,
    });

    return NextResponse.json(
      { error: "Failed to import repositories", details: message },
      { status: 500 }
    );
  }
}
