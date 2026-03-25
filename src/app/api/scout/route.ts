import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { searchGitHubRepos } from "@/lib/github";
import {
  buildSearchQueries,
  generateScoutResponse,
  type UserContext,
} from "@/lib/scout-ai";

export interface Refinement {
  type: "more" | "less";
  signal: string;
}

// POST /api/scout — enhanced scout with refinement support
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { message, refinements = [], sessionId } = body as {
      message: string;
      refinements?: Refinement[];
      sessionId?: string;
    };

    if (!message || typeof message !== "string" || message.trim().length === 0) {
      return NextResponse.json(
        { error: "Message content is required" },
        { status: 400 }
      );
    }

    // Get GitHub access token
    const account = await prisma.account.findFirst({
      where: { userId: session.user.id, provider: "github" },
    });

    if (!account?.access_token) {
      return NextResponse.json(
        { error: "GitHub account not connected" },
        { status: 403 }
      );
    }

    // Fetch user settings for scoutMinRepos
    const userSettings = await prisma.userSettings.findUnique({
      where: { userId: session.user.id },
      select: { scoutMinRepos: true },
    });
    const scoutMinRepos = userSettings?.scoutMinRepos ?? 5;

    // Fetch user repos for context
    const userRepos = await prisma.repo.findMany({
      where: { userId: session.user.id },
      select: {
        fullName: true,
        language: true,
        description: true,
        source: true,
        repoTags: {
          include: { tag: { select: { name: true } } },
        },
      },
    });

    const feedbackRecords = await prisma.recommendationFeedback.findMany({
      where: { userId: session.user.id },
      select: { repoFullName: true, feedback: true },
    });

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
    };

    // Build enhanced message with refinements injected
    let enhancedMessage = message.trim();
    if (refinements.length > 0) {
      const moreSignals = refinements
        .filter((r) => r.type === "more")
        .map((r) => r.signal);
      const lessSignals = refinements
        .filter((r) => r.type === "less")
        .map((r) => r.signal);

      const refinementContext: string[] = [];
      if (moreSignals.length > 0) {
        refinementContext.push(`User wants MORE of: ${moreSignals.join(", ")}`);
      }
      if (lessSignals.length > 0) {
        refinementContext.push(`User wants LESS of: ${lessSignals.join(", ")}`);
      }
      enhancedMessage += `\n\n[Refinement context: ${refinementContext.join(". ")}]`;
    }

    // Add deeper analysis signals to context
    const userLangs = [...new Set(userRepos.map((r) => r.language).filter(Boolean))];
    const userDeps = [...new Set(userRepos.flatMap((r) => r.repoTags.map((rt) => rt.tag.name)))];
    if (userLangs.length > 0 || userDeps.length > 0) {
      const signals: string[] = [];
      if (userLangs.length > 0) {
        signals.push(`User's primary languages: ${userLangs.slice(0, 5).join(", ")}`);
      }
      if (userDeps.length > 0) {
        signals.push(`User's interests/tags: ${userDeps.slice(0, 10).join(", ")}`);
      }
      enhancedMessage += `\n\n[Analysis signals: ${signals.join(". ")}. Prefer repos with active commit history, healthy community (contributor diversity, active issue responses), and dependency overlap with user's stack.]`;
    }

    // Build search queries and search GitHub
    const queries = buildSearchQueries(enhancedMessage);
    const allRepos = new Map<number, any>();
    for (const query of queries) {
      try {
        const results = await searchGitHubRepos(account.access_token, query, 30);
        for (const repo of results) {
          if (!allRepos.has(repo.githubId)) {
            allRepos.set(repo.githubId, repo);
          }
        }
      } catch (error) {
        console.warn(`Search query failed: "${query}"`, error);
      }
    }

    const uniqueRepos = Array.from(allRepos.values());

    // Get conversation history if sessionId provided
    let conversationHistory: { role: string; content: string }[] = [];
    if (sessionId) {
      const history = await prisma.chatMessage.findMany({
        where: { sessionId },
        orderBy: { createdAt: "asc" },
        take: 20,
      });
      conversationHistory = history.map((m) => ({
        role: m.role,
        content: m.content,
      }));
    }

    // Generate AI response with refinement-enhanced message
    const scoutResponse = await generateScoutResponse(
      enhancedMessage,
      uniqueRepos,
      conversationHistory,
      userContext,
      scoutMinRepos
    );

    // Enhance suggestions with deeper analysis explanations
    const enhancedSuggestions = scoutResponse.suggestions.map((s) => {
      const explanations: string[] = [];
      if (s.repo.stargazersCount > 1000) {
        explanations.push(`Active community with ${s.repo.stargazersCount.toLocaleString()} stars`);
      }
      if (s.repo.language && userLangs.includes(s.repo.language)) {
        explanations.push(`Written in ${s.repo.language}, matching your stack`);
      }
      const matchedTags = s.relevantFeatures.filter((f) =>
        userDeps.some((d) => f.toLowerCase().includes(d.toLowerCase()))
      );
      if (matchedTags.length > 0) {
        explanations.push(`Shares dependencies with your repos`);
      }
      return {
        ...s,
        deepAnalysis: explanations.length > 0 ? explanations : ["Recommended based on your query"],
      };
    });

    return NextResponse.json({
      message: scoutResponse.message,
      suggestions: enhancedSuggestions,
      followUpQuestion: scoutResponse.followUpQuestion,
      refinementsApplied: refinements,
    });
  } catch (error: any) {
    console.error("POST /api/scout error:", error);
    return NextResponse.json(
      { error: "Internal server error", details: error.message },
      { status: 500 }
    );
  }
}
