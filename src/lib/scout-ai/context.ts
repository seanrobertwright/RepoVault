import { prisma } from "../prisma";
import type { UserContext } from "./types";

/**
 * Fetch user repos + feedback from the database and assemble a UserContext.
 * The trending route can pass recentlyViewed fullNames for activity-weighted scoring.
 */
export async function buildUserContext(
  userId: string,
  options?: { includeRecentlyViewed?: string[] }
): Promise<{ userContext: UserContext; userRepos: Array<{ fullName: string; language: string | null; description: string | null; source: string; repoTags: Array<{ tag: { name: string } }> }> }> {
  const [userRepos, feedbackRecords] = await Promise.all([
    prisma.repo.findMany({
      where: { userId },
      select: {
        fullName: true,
        language: true,
        description: true,
        source: true,
        repoTags: {
          where: { tag: { userId } },
          include: { tag: { select: { name: true } } },
        },
      },
    }),
    prisma.recommendationFeedback.findMany({
      where: { userId },
      select: { repoFullName: true, feedback: true },
    }),
  ]);

  const userContext: UserContext = {
    repos: userRepos.map((r) => ({
      fullName: r.fullName,
      language: r.language,
      tags: r.repoTags.map((rt) => rt.tag.name),
      source: r.source,
    })),
    feedback: feedbackRecords.map((f) => ({
      repoFullName: f.repoFullName,
      feedback: f.feedback as "up" | "down",
    })),
    ...(options?.includeRecentlyViewed ? { recentlyViewed: options.includeRecentlyViewed } : {}),
  };

  return { userContext, userRepos };
}
