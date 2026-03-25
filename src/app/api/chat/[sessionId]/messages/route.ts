import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { searchGitHubRepos } from "@/lib/github";
import {
  buildSearchQueries,
  generateScoutResponse,
  type RepoSuggestion,
  type UserContext,
} from "@/lib/scout-ai";

// POST /api/chat/[sessionId]/messages — send a message and get AI response
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { sessionId } = await params;
    const body = await request.json();
    const { content, refinements = [] } = body as {
      content: string;
      refinements?: Array<{ type: "more" | "less"; signal: string }>;
    };

    if (!content || typeof content !== "string" || content.trim().length === 0) {
      return NextResponse.json(
        { error: "Message content is required" },
        { status: 400 }
      );
    }

    // Verify session ownership
    const chatSession = await prisma.chatSession.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    });

    if (!chatSession) {
      return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
    }

    if (chatSession.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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

    // Fetch all user repos for context (no limit — scout needs full picture)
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

    // Fetch user's feedback history
    const feedbackRecords = await prisma.recommendationFeedback.findMany({
      where: { userId: session.user.id },
      select: { repoFullName: true, feedback: true },
    });

    // Build UserContext for AI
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

    const userRepoFullNames = new Set(userRepos.map((r) => r.fullName));

    // Save user message
    const userMessage = await prisma.chatMessage.create({
      data: {
        sessionId,
        role: "user",
        content: content.trim(),
      },
    });

    // Get conversation history for context
    const history = await prisma.chatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: "asc" },
      take: 20, // Limit history for API calls
    });

    const conversationHistory = history.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    // Enhance the query with refinements if present
    let enhancedContent = content;
    if (refinements.length > 0) {
      const moreSignals = refinements.filter((r) => r.type === "more").map((r) => r.signal);
      const lessSignals = refinements.filter((r) => r.type === "less").map((r) => r.signal);
      const parts: string[] = [];
      if (moreSignals.length > 0) parts.push(`User wants MORE of: ${moreSignals.join(", ")}`);
      if (lessSignals.length > 0) parts.push(`User wants LESS of: ${lessSignals.join(", ")}`);
      enhancedContent += `\n\n[Refinement context: ${parts.join(". ")}]`;
    }

    // Build search queries from user's message
    const queries = buildSearchQueries(enhancedContent);

    // Search GitHub with multiple queries for breadth
    const allRepos = new Map<number, any>();
    for (const query of queries) {
      try {
        const results = await searchGitHubRepos(
          account.access_token,
          query,
          30
        );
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

    // Generate AI response (using enhanced content with refinements)
    const scoutResponse = await generateScoutResponse(
      enhancedContent,
      uniqueRepos,
      conversationHistory,
      userContext,
      scoutMinRepos
    );

    // Build the assistant message content
    let assistantContent = scoutResponse.message;
    if (scoutResponse.followUpQuestion) {
      assistantContent += "\n\n" + scoutResponse.followUpQuestion;
    }

    // Save assistant message with repo results
    const assistantMessage = await prisma.chatMessage.create({
      data: {
        sessionId,
        role: "assistant",
        content: assistantContent,
        repoResults: JSON.stringify(scoutResponse.suggestions),
      },
    });

    // Update session title based on first user message
    const messageCount = await prisma.chatMessage.count({
      where: { sessionId, role: "user" },
    });

    if (messageCount === 1) {
      // Generate a title from the first message
      const title =
        content.length > 50 ? content.substring(0, 47) + "..." : content;
      await prisma.chatSession.update({
        where: { id: sessionId },
        data: { title },
      });
    }

    // Update session timestamp
    await prisma.chatSession.update({
      where: { id: sessionId },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({
      userMessage,
      assistantMessage: {
        ...assistantMessage,
        repoResults: scoutResponse.suggestions,
      },
      userRepoFullNames: Array.from(userRepoFullNames),
    });
  } catch (error: any) {
    console.error("POST /api/chat/[sessionId]/messages error:", error);
    return NextResponse.json(
      { error: "Internal server error", details: error.message },
      { status: 500 }
    );
  }
}
