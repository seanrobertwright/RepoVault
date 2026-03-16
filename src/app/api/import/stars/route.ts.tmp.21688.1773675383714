import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchStarredRepos } from "@/lib/github";
import { SessionWithToken } from "@/lib/auth";
import { syncRepoTopicsAsTags } from "@/lib/sync-tags";

export const maxDuration = 60; // Allow more time for API requests

export async function POST() {
  try {
    const session = (await auth()) as SessionWithToken;

    if (!session?.user?.id || !session?.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // 1. Fetch from GitHub
    const repos = await fetchStarredRepos(session.accessToken);
    
    // 2. Upsert into database
    let createdCount = 0;
    let updatedCount = 0;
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
            source: "star",
          },
        });
        repoId = existing.id;
        updatedCount++;
      } else {
        const created = await prisma.repo.create({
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
            source: "star",
            userId: session.user.id,
          },
        });
        repoId = created.id;
        createdCount++;
      }

      // Sync GitHub topics as tags
      if (repo.topics.length > 0) {
        tagsCreated += await syncRepoTopicsAsTags(repoId, repo.topics, session.user.id);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Sync complete. ${createdCount} created, ${updatedCount} updated, ${tagsCreated} new tags.`,
      stats: { created: createdCount, updated: updatedCount, tagsCreated }
    });
  } catch (error: any) {
    console.error("Error syncing stars:", error);
    return NextResponse.json(
      { error: error.message || "Failed to sync started repositories" },
      { status: 500 }
    );
  }
}
