import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchTrendingByTimeWindow } from "@/lib/github";
import { buildUserContext, calculateRelevanceScore, UserContext } from "@/lib/scout-ai";
import type { NormalizedRepo } from "@/lib/github";

interface TrendingRepoBase {
  githubId: number;
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  url: string;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  topics: string[];
}

interface ForYouRepo extends TrendingRepoBase {
  reason: string;
  personalScore: number;
  whyTrending: string;
}

interface ExploreRepo extends TrendingRepoBase {
  whyTrending: string;
}

interface TrendingResponse {
  forYou: ForYouRepo[];
  explore: ExploreRepo[];
  filters: {
    timeWindow: "day" | "week" | "month";
    language: string | null;
    sort: "personalized" | "trending";
  };
  meta: {
    source: "ai-agent" | "fallback";
    cachedAt?: string;
    refreshedAt: string;
  };
}

// Server-side in-memory cache
const trendingCache = new Map<
  string,
  { data: TrendingResponse; expiresAt: number }
>();

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const account = await prisma.account.findFirst({
      where: { userId: session.user.id, provider: "github" },
    });

    if (!account?.access_token) {
      return NextResponse.json(
        { error: "GitHub account not connected" },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const timeWindow = (url.searchParams.get("window") || "week") as
      | "day"
      | "week"
      | "month";
    const language = url.searchParams.get("language") || null;
    const sortMode = (url.searchParams.get("sort") || "personalized") as "personalized" | "trending";
    const refresh = url.searchParams.get("refresh") === "true";
    const limitParam = url.searchParams.get("limit");
    const limit = limitParam ? Math.min(Math.max(parseInt(limitParam, 10) || 50, 5), 100) : 50;
    const recommendedLimitParam = url.searchParams.get("recommendedLimit");
    const recommendedLimit = recommendedLimitParam ? Math.max(parseInt(recommendedLimitParam, 10) || 10, 5) : 10;
    const recentlyViewedParam = url.searchParams.get("recentlyViewed");
    const recentlyViewed = recentlyViewedParam
      ? recentlyViewedParam.split(",").filter(Boolean)
      : [];

    // Validate timeWindow
    if (!["day", "week", "month"].includes(timeWindow)) {
      return NextResponse.json(
        { error: "Invalid window parameter. Use day, week, or month." },
        { status: 400 }
      );
    }

    // Check cache (bypass if refresh=true)
    const cacheKey = `${session.user.id}:${timeWindow}:${language || "all"}:${limit}:${recommendedLimit}`;
    if (!refresh) {
      const cached = trendingCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return NextResponse.json({
          ...cached.data,
          filters: { ...cached.data.filters, sort: sortMode },
          meta: { ...cached.data.meta, cachedAt: new Date(cached.expiresAt - 5 * 60 * 1000).toISOString() },
        });
      }
    } else {
      // Clear cache for this key on refresh
      trendingCache.delete(cacheKey);
    }

    // Fetch user repos + feedback and build UserContext
    const { userContext, userRepos } = await buildUserContext(session.user.id, {
      includeRecentlyViewed: recentlyViewed,
    });

    // Fetch dismissed repos
    const dismissedRecords = await prisma.dismissedRepo.findMany({
      where: { userId: session.user.id },
      select: { repoFullName: true },
    });
    const dismissedSet = new Set(dismissedRecords.map((d) => d.repoFullName));

    // Extract top languages and tags for personalized queries
    const langCounts = new Map<string, number>();
    for (const r of userRepos) {
      if (r.language) {
        const lang = r.language.toLowerCase();
        langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
      }
    }
    const topLanguages = [...langCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([lang]) => lang);

    // "For You" section: try Python agent first, fallback to calculateRelevanceScore
    let forYouRepos: Array<NormalizedRepo & { reason: string }> = [];
    let metaSource: "ai-agent" | "fallback" = "fallback";

    // Fetch explore repos (general trending)
    // Fetch enough repos to satisfy both the explore display and recommendation pool
    const fetchLimit = Math.max(limit, recommendedLimit, 50);
    const exploreRaw = await fetchTrendingByTimeWindow(account.access_token, {
      timeWindow,
      language: language || undefined,
      limit: fetchLimit,
    });

    try {
      // Try Python AI Agent with 45-second timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const userInterests = userRepos.map((r) => ({
        name: r.fullName,
        description: r.description,
        language: r.language,
        tags: r.repoTags.map((rt) => rt.tag.name),
      }));

      const pythonRes = await fetch(
        `${process.env.PYTHON_AGENT_URL}/api/recommendations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userInterests,
            trendingRepos: exploreRaw.map((r) => ({
              fullName: r.fullName,
              description: r.description,
              language: r.language,
            })),
            recommendedLimit,
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeoutId);

      if (!pythonRes.ok) {
        throw new Error(
          `Python AI Agent error: ${pythonRes.status} ${pythonRes.statusText}`
        );
      }

      const data = await pythonRes.json();
      const recommendations = data.recommendations || [];

      forYouRepos = recommendations
        .map((rec: { fullName: string; reason?: string }) => {
          const matchedRepo = exploreRaw.find(
            (r) => r.fullName === rec.fullName
          );
          if (!matchedRepo) return null;
          return { ...matchedRepo, reason: rec.reason || "Recommended by AI analysis." };
        })
        .filter(Boolean) as Array<NormalizedRepo & { reason: string }>;

      // Backfill with fallback-scored repos if AI returned fewer than requested
      if (forYouRepos.length < recommendedLimit) {
        const aiFullNames = new Set(forYouRepos.map((r) => r.fullName));
        const backfill = exploreRaw
          .filter((r) => !aiFullNames.has(r.fullName))
          .map((repo) => {
            const { score, reason } = calculateRelevanceScore(repo, userContext);
            return { ...repo, reason, _score: score };
          })
          .sort((a, b) => b._score - a._score)
          .slice(0, recommendedLimit - forYouRepos.length)
          .map(({ _score, ...rest }) => rest) as Array<NormalizedRepo & { reason: string }>;
        forYouRepos = [...forYouRepos, ...backfill];
      }

      metaSource = "ai-agent";
    } catch (error: unknown) {
      // Fallback: use calculateRelevanceScore
      console.warn(
        "Python AI Agent unavailable for trending, using fallback scoring:",
        error
      );

      forYouRepos = exploreRaw
        .map((repo) => {
          const { score, reason } = calculateRelevanceScore(repo, userContext);
          return { ...repo, reason, _score: score };
        })
        .sort(
          (a, b) =>
            (b as { _score: number })._score - (a as { _score: number })._score
        )
        .slice(0, recommendedLimit)
        .map(({ _score, ...rest }) => rest) as Array<
        NormalizedRepo & { reason: string }
      >;

      metaSource = "fallback";
    }

    // Build personalization scores for forYou repos
    // Extract user interest signals for personalization
    const userTopics = new Set(userRepos.flatMap(r => r.repoTags.map(rt => rt.tag.name.toLowerCase())));
    const userLanguages = new Set(userRepos.map(r => r.language?.toLowerCase()).filter(Boolean) as string[]);

    function computePersonalScore(repo: NormalizedRepo): number {
      let score = 0;
      // Language overlap (weight 0.3, max 3 points)
      if (repo.language && userLanguages.has(repo.language.toLowerCase())) {
        score += 3;
      }
      // Topic/tag overlap (weight 0.3, max 3 points)
      const repoTopics = repo.topics.map(t => t.toLowerCase());
      const topicOverlap = repoTopics.filter(t => userTopics.has(t)).length;
      score += Math.min(topicOverlap, 3);
      // Community signals (weight 0.2, max 2 points)
      if (repo.stargazersCount > 5000) score += 2;
      else if (repo.stargazersCount > 500) score += 1;
      // Recency / activity (weight 0.2, max 2 points)
      if (repo.lastActivityAt) {
        const daysSince = (Date.now() - new Date(repo.lastActivityAt).getTime()) / 86400000;
        if (daysSince < 7) score += 2;
        else if (daysSince < 30) score += 1;
      }
      return Math.min(score, 10);
    }

    function generateWhyTrending(repo: NormalizedRepo, personal: boolean): string {
      const signals: string[] = [];
      if (repo.stargazersCount > 1000) {
        signals.push(`${repo.stargazersCount.toLocaleString()} stars`);
      }
      if (repo.language && personal && userLanguages.has(repo.language.toLowerCase())) {
        signals.push(`Matches your ${repo.language} repos`);
      } else if (repo.language) {
        signals.push(`Trending in ${repo.language}`);
      }
      if (repo.topics.length > 0) {
        const matchedTopics = repo.topics.filter(t => userTopics.has(t.toLowerCase()));
        if (matchedTopics.length > 0) {
          signals.push(`Matches your interests: ${matchedTopics.slice(0, 2).join(", ")}`);
        }
      }
      if (repo.lastActivityAt) {
        const daysSince = (Date.now() - new Date(repo.lastActivityAt).getTime()) / 86400000;
        if (daysSince < 3) signals.push("Active in last 3 days");
      }
      return signals.length > 0 ? signals[0] : "Trending on GitHub";
    }

    // Dedup: remove from explore any repos in forYou
    const forYouIds = new Set(forYouRepos.map((r) => r.githubId));
    const exploreFiltered = exploreRaw.filter(
      (r) => !forYouIds.has(r.githubId)
    );

    // Filter dismissed from both sections
    const forYouFinal = forYouRepos.filter(
      (r) => !dismissedSet.has(r.fullName)
    );
    const exploreFinal = exploreFiltered.filter(
      (r) => !dismissedSet.has(r.fullName)
    );

    const now = new Date().toISOString();

    const response: TrendingResponse = {
      forYou: forYouFinal.slice(0, recommendedLimit).map((r) => ({
        githubId: r.githubId,
        fullName: r.fullName,
        name: r.name,
        owner: r.owner,
        description: r.description,
        url: r.url,
        language: r.language,
        stargazersCount: r.stargazersCount,
        forksCount: r.forksCount,
        reason: r.reason,
        topics: r.topics,
        personalScore: computePersonalScore(r),
        whyTrending: generateWhyTrending(r, true),
      })),
      explore: exploreFinal.slice(0, limit).map((r) => ({
        githubId: r.githubId,
        fullName: r.fullName,
        name: r.name,
        owner: r.owner,
        description: r.description,
        url: r.url,
        language: r.language,
        stargazersCount: r.stargazersCount,
        forksCount: r.forksCount,
        topics: r.topics,
        whyTrending: generateWhyTrending(r, false),
      })),
      filters: {
        timeWindow,
        language,
        sort: sortMode,
      },
      meta: {
        source: metaSource,
        refreshedAt: now,
      },
    };

    // Cache the response (5 minutes)
    trendingCache.set(cacheKey, {
      data: response,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    return NextResponse.json(response);
  } catch (error: unknown) {
    console.error("Error generating trending repos:", error);
    const message =
      error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Internal Server Error", details: message },
      { status: 500 }
    );
  }
}
