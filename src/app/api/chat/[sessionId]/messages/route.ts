import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  buildUserContext,
  generateScoutResponse,
} from "@/lib/scout-ai";
import { errorMessage } from "@/lib/errors";

// POST /api/chat/[sessionId]/messages — send a message and get AI response
// DEPRECATED: Use /api/chat/[sessionId]/messages/stream instead
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  console.warn("[DEPRECATED] POST /api/chat/[sessionId]/messages — use /messages/stream instead");

  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { sessionId } = await params;
    const body = await request.json();
    const { content } = body as {
      content: string;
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

    // Fetch user repos + feedback and build UserContext
    const { userContext, userRepos } = await buildUserContext(session.user.id);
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

    // Generate AI response (no GitHub search — use streaming endpoint for full orchestration)
    const scoutResponse = await generateScoutResponse(
      content,
      [],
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
  } catch (error) {
    console.error("POST /api/chat/[sessionId]/messages error:", error);
    return NextResponse.json(
      { error: "Internal server error", details: errorMessage(error, String(error)) },
      { status: 500 }
    );
  }
}
