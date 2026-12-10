import { prisma } from "@/lib/prisma";
import { hasErrorCode } from "@/lib/errors";

const TAG_COLORS = ["#00f0ff", "#ff2d95", "#b44dff", "#00ff88", "#ff6e27", "#f0c000", "#ff00ff", "#4488ff"];

/**
 * Sync GitHub topics to the app's tag system.
 * Creates missing tags and links them to the repo.
 */
export async function syncRepoTopicsAsTags(
  repoId: string,
  topics: string[],
  userId: string
): Promise<number> {
  if (topics.length === 0) return 0;

  let created = 0;

  // Get all existing tags for this user in one query
  const existingTags = await prisma.tag.findMany({
    where: { userId },
    select: { id: true, name: true },
  });

  const tagByName = new Map(existingTags.map((t) => [t.name.toLowerCase(), t]));

  for (const topic of topics) {
    const normalized = topic.toLowerCase();
    let tag = tagByName.get(normalized);

    // Create tag if it doesn't exist
    if (!tag) {
      const color = TAG_COLORS[created % TAG_COLORS.length];
      tag = await prisma.tag.create({
        data: {
          name: topic,
          color,
          userId,
        },
        select: { id: true, name: true },
      });
      tagByName.set(normalized, tag);
      created++;
    }

    // Link tag to repo (ignore if already linked)
    try {
      await prisma.repoTag.create({
        data: { repoId, tagId: tag.id },
      });
    } catch (e) {
      // P2002 = unique constraint (already linked)
      if (!hasErrorCode(e, "P2002")) throw e;
    }
  }

  return created;
}
