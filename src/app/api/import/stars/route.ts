import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchStarredRepos } from "@/lib/github";
import { SessionWithToken } from "@/lib/auth";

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

    for (const repo of repos) {
      const existing = await prisma.repo.findUnique({
        where: { githubId: repo.githubId },
      });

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
            source: "star", // ensure source is set
          },
        });
        updatedCount++;
      } else {
        await prisma.repo.create({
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
        createdCount++;
      }
    }

    return NextResponse.json({
      success: true,
      message: `Sync complete. ${createdCount} created, ${updatedCount} updated.`,
      stats: { created: createdCount, updated: updatedCount }
    });
  } catch (error: any) {
    console.error("Error syncing stars:", error);
    return NextResponse.json(
      { error: error.message || "Failed to sync started repositories" },
      { status: 500 }
    );
  }
}
