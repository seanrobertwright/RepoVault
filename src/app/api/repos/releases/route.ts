import { NextResponse } from "next/server";
import { auth, getGitHubAccessToken } from "@/lib/auth";
import type { SessionWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchRepoReleases } from "@/lib/github";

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
    // Fetch all repos belonging to the current user
    const repos: { id: string; owner: string; name: string }[] =
      await prisma.repo.findMany({
        where: { userId: session.user.id },
        select: {
          id: true,
          owner: true,
          name: true,
        },
      });

    let updatedCount = 0;
    let errorCount = 0;

    // Process repos in batches to avoid overwhelming the GitHub API
    const BATCH_SIZE = 10;

    for (let i = 0; i < repos.length; i += BATCH_SIZE) {
      const batch = repos.slice(i, i + BATCH_SIZE);

      const results = await Promise.allSettled(
        batch.map(async (repo) => {
          const release = await fetchRepoReleases(
            accessToken,
            repo.owner,
            repo.name
          );

          if (release) {
            await prisma.repo.update({
              where: { id: repo.id },
              data: {
                latestRelease: release.tagName,
                latestReleaseAt: release.publishedAt,
              },
            });
            return true;
          }
          return false;
        })
      );

      for (const result of results) {
        if (result.status === "fulfilled" && result.value) {
          updatedCount++;
        } else if (result.status === "rejected") {
          errorCount++;
          console.error("Failed to fetch release:", result.reason);
        }
      }
    }

    return NextResponse.json({
      success: true,
      totalRepos: repos.length,
      releasesUpdated: updatedCount,
      errors: errorCount,
    });
  } catch (error) {
    console.error("Failed to refresh releases:", error);

    const message =
      error instanceof Error ? error.message : "Unknown error occurred";

    return NextResponse.json(
      { error: "Failed to refresh release info", details: message },
      { status: 500 }
    );
  }
}
