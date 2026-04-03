import type { NormalizedRepo } from "../github";
import type { UserContext } from "./types";

export function calculateRelevanceScore(repo: NormalizedRepo, userContext: UserContext): { score: number; reason: string } {
  let score = 0;
  const reasons: string[] = [];

  // Language match (0-3 points)
  const userLangs = userContext.repos.map(r => r.language).filter(Boolean) as string[];
  const langCounts = new Map<string, number>();
  for (const lang of userLangs) {
    langCounts.set(lang.toLowerCase(), (langCounts.get(lang.toLowerCase()) || 0) + 1);
  }
  if (repo.language && langCounts.has(repo.language.toLowerCase())) {
    score += 3;
    reasons.push(`Written in ${repo.language}, which matches your collection`);
  }

  // Topic overlap (0-4 points)
  const userTags = new Set(userContext.repos.flatMap(r => r.tags).map(t => t.toLowerCase()));
  const repoTopics = repo.topics.map(t => t.toLowerCase());
  const overlap = repoTopics.filter(t => userTags.has(t));
  if (overlap.length > 0) {
    score += Math.min(overlap.length * 2, 4);
    reasons.push(`Topics overlap with your interests: ${overlap.slice(0, 3).join(', ')}`);
  }

  // Star count (0-2 points, log scale)
  if (repo.stargazersCount > 1000) {
    score += 2;
    reasons.push(`Popular project with ${repo.stargazersCount.toLocaleString()} stars`);
  } else if (repo.stargazersCount > 100) {
    score += 1;
  }

  // Recency (0-1 point)
  if (repo.lastActivityAt) {
    const daysSinceActivity = (Date.now() - new Date(repo.lastActivityAt).getTime()) / 86400000;
    if (daysSinceActivity < 7) {
      score += 1;
      reasons.push('Recently active');
    }
  }

  // Activity-weighted context boost (0-2 points)
  if (userContext.recentlyViewed && userContext.recentlyViewed.length > 0) {
    const recentRepos = userContext.repos.filter(r => userContext.recentlyViewed!.includes(r.fullName));
    const recentLangs = new Set(recentRepos.map(r => r.language?.toLowerCase()).filter(Boolean));
    const recentTags = new Set(recentRepos.flatMap(r => r.tags).map(t => t.toLowerCase()));

    let activityBoost = 0;
    if (repo.language && recentLangs.has(repo.language.toLowerCase())) {
      activityBoost += 1;
    }
    if (repoTopics.some(t => recentTags.has(t))) {
      activityBoost += 1;
    }
    if (activityBoost > 0) {
      score += activityBoost;
      reasons.push('Matches your recent activity');
    }
  }

  // Feedback boost/penalty
  if (userContext.feedback) {
    const fb = userContext.feedback.find(f => f.repoFullName === repo.fullName);
    if (fb) {
      score += fb.feedback === 'up' ? 2 : -3;
    }
  }

  const reason = reasons.length > 0 ? reasons.join('. ') + '.' : `Trending ${repo.language || 'open-source'} project.`;
  return { score: Math.max(0, Math.min(score, 10)), reason };
}
