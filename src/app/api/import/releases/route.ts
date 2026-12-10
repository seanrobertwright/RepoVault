import { NextResponse } from "next/server";
import { auth, getGitHubAccessToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchRepoReleases } from "@/lib/github";
import { SessionWithToken } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";

export const maxDuration = 60; // Allow more time for API requests

export async function POST(request: Request) {
  try {
    const session = (await auth()) as SessionWithToken;

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const accessToken = await getGitHubAccessToken(session.user.id);
    if (!accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Optional: Accept a list of repo IDs to sync, otherwise sync all of them.
    // For V1, we'll sync all repos that don't have a release fetched yet, or 
    // we can sync all of them. To respect rate limits, let's sync up to 100 at a time
    // that have the oldest `latestReleaseAt` or null.
    
    // Parse request body for possible options
    let limit = 50;
    try {
      const body = await request.json();
      if (body.limit && typeof body.limit === 'number') {
        limit = body.limit;
      }
    } catch {
      // Ignore JSON parse errors if body is empty
    }

    // Get repos to sync: prioritize those with null latestReleaseAt, then order by oldest checked
    const reposToSync = await prisma.repo.findMany({
      where: { userId: session.user.id },
      orderBy: [
        { latestReleaseAt: { sort: 'asc', nulls: 'first' } },
        { updatedAt: 'asc' }
      ],
      take: limit,
      select: {
        id: true,
        owner: true,
        name: true,
      }
    });

    let updatedCount = 0;
    let errorCount = 0;

    // Process sequentially to be nice to the GitHub API rate limits
    for (const repo of reposToSync) {
      try {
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
              latestReleaseAt: release.publishedAt || new Date(),
            },
          });
          updatedCount++;
        } else {
           // Mark that we checked so we don't keep picking it first
           await prisma.repo.update({
            where: { id: repo.id },
            data: {
              latestReleaseAt: new Date(0), // Use epoch to indicate checked but no release
            },
          });
        }
      } catch (error) {
        console.error(`Failed to fetch release for ${repo.owner}/${repo.name}:`, error);
        errorCount++;
      }
    }

    return NextResponse.json({
      success: true,
      message: `Release sync complete. ${updatedCount} updated, ${errorCount} errors.`,
      stats: { processed: reposToSync.length, updated: updatedCount, errors: errorCount }
    });

  } catch (error) {
    console.error("Error syncing releases:", error);
    return NextResponse.json(
      { error: errorMessage(error, "Failed to sync releases") },
      { status: 500 }
    );
  }
}
