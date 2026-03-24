import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchTrendingByTimeWindow } from "@/lib/github";
import { calculateRelevanceScore, UserContext } from "@/lib/scout-ai";
import type { NormalizedRepo } from "@/lib/github";

interface TrendingResponse {
  forYou: Array<{
    githubId: number;
    fullName: string;
    name: string;
    owner: string;
    description: string | null;
    url: string;
    language: string | null;
    stargazersCount: number;
    forksCount: number;
    reason: string;
    topics: string[];
  }>;
  explore: Array<{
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
  }>;
  filters: {
    timeWindow: "day" | "week" | "month";
    language: string | null;
  };
  meta: {
    source: "ai-agent" | "fallback";
    cachedAt?: string;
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

    // Check cache
    const cacheKey = `${session.user.id}:${timeWindow}:${language || "all"}`;
    const cached = trendingCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json({
        ...cached.data,
        meta: { ...cached.data.meta, cachedAt: new Date(cached.expiresAt - 5 * 60 * 1000).toISOString() },
      });
    }

    // Fetch ALL user repos for context
    const userRepos = await prisma.repo.findMany({
      where: { userId: session.user.id },
      select: {
        fullName: true,
        language: true,
        description: true,
        source: true,
        repoTags: { include: { tag: true } },
      },
    });

    // Fetch dismissed repos
    const dismissedRecords = await prisma.dismissedRepo.findMany({
      where: { userId: session.user.id },
      select: { repoFullName: true },
    });
    const dismissedSet = new Set(dismissedRecords.map((d) => d.repoFullName));

    // Fetch feedback
    const feedbackRecords = await prisma.recommendationFeedback.findMany({
      where: { userId: session.user.id },
    });

    // Build UserContext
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
      recentlyViewed,
    };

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
    const exploreRaw = await fetchTrendingByTimeWindow(account.access_token, {
      timeWindow,
      language: language || undefined,
      limit: 50,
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
        .slice(0, 15)
        .map(({ _score, ...rest }) => rest) as Array<
        NormalizedRepo & { reason: string }
      >;

      metaSource = "fallback";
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

    const response: TrendingResponse = {
      forYou: forYouFinal.map((r) => ({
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
      })),
      explore: exploreFinal.slice(0, 30).map((r) => ({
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
      })),
      filters: {
        timeWindow,
        language,
      },
      meta: {
        source: metaSource,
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
