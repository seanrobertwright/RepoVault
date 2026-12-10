import { NextRequest } from "next/server";
import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAISettings } from "@/lib/ai/ai-settings";
import { createAIProvider } from "@/lib/ai/provider-factory";
import { buildUserContext } from "@/lib/scout-ai/context";
import { buildScoutSystemPrompt } from "@/lib/scout-ai/system-prompt";
import { SCOUT_TOOLS, createToolExecutor } from "@/lib/scout-ai/agent";
import { logUsage } from "@/lib/ai/usage-tracker";
import type { Message } from "@/lib/ai/types";
import type { RepoSuggestion } from "@/lib/scout-ai/types";
import type { GitHubRepoDetail } from "@/lib/scout-ai/tools/types";

export const maxDuration = 60;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  const accessToken = await getGitHubAccessToken(session.user.id);
  if (!accessToken) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { sessionId } = await params;

  const chatSession = await prisma.chatSession.findFirst({
    where: { id: sessionId, userId: session.user.id },
  });
  if (!chatSession) {
    return new Response(JSON.stringify({ error: "Session not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { content } = (await request.json()) as { content: string };
  if (!content?.trim()) {
    return new Response(JSON.stringify({ error: "Content required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Save user message immediately
  await prisma.chatMessage.create({
    data: { sessionId, role: "user", content: content.trim() },
  });

  // Update session title on first message
  const messageCount = await prisma.chatMessage.count({ where: { sessionId } });
  if (messageCount === 1) {
    const title = content.trim().slice(0, 60) + (content.trim().length > 60 ? "..." : "");
    await prisma.chatSession.update({ where: { id: sessionId }, data: { title } });
  }

  // Load context
  const { userContext } = await buildUserContext(session.user.id);
  const githubToken = accessToken;

  // Load AI provider — fail fast with specific error
  const aiSettings = await getAISettings();
  if (aiSettings.provider === "none") {
    return new Response(
      JSON.stringify({ error: "No AI provider configured. Go to Settings → AI and select a provider." }),
      { status: 501, headers: { "Content-Type": "application/json" } }
    );
  }
  const provider = await createAIProvider(aiSettings);
  if (!provider) {
    return new Response(
      JSON.stringify({ error: `Failed to initialize AI provider "${aiSettings.provider}". Check Settings → AI configuration.` }),
      { status: 502, headers: { "Content-Type": "application/json" } }
    );
  }
  if (!provider.streamChatWithTools) {
    return new Response(
      JSON.stringify({ error: `AI provider "${aiSettings.provider}" does not support tool-use streaming.` }),
      { status: 501, headers: { "Content-Type": "application/json" } }
    );
  }

  // Build conversation history
  const history = await prisma.chatMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: "asc" },
    select: { role: true, content: true },
  });

  const messages: Message[] = [
    { role: "system", content: buildScoutSystemPrompt(userContext) },
    ...history.map((m) => ({ role: m.role as "system" | "user" | "assistant", content: m.content })),
  ];

  // Set up tool executor with repo collector
  const repoCollector: GitHubRepoDetail[] = [];
  const executeToolCall = createToolExecutor(githubToken, repoCollector);

  // Create SSE stream
  const encoder = new TextEncoder();
  const abortController = new AbortController();
  // The Claude CLI starts a program for every round, so it is often slower than this.
  // It limits each of those runs itself.
  const overallTimeout =
    aiSettings.provider === "claude-cli"
      ? undefined
      : setTimeout(() => abortController.abort(), 60_000);

  const stream = new ReadableStream({
    async start(controller) {
      function send(event: string, data: unknown) {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      }

      try {
        let accumulatedText = "";

        const aiStream = provider.streamChatWithTools!(
          messages,
          SCOUT_TOOLS,
          executeToolCall,
          {
            model: aiSettings.model,
            maxTokens: 4096,
            temperature: 0.7,
            signal: abortController.signal,
          }
        );

        for await (const chunk of aiStream) {
          switch (chunk.type) {
            case "text":
              accumulatedText += chunk.content;
              send("text", { content: chunk.content });
              break;
            case "tool_call":
              if (chunk.toolCall) {
                send("tool_call", {
                  tool: chunk.toolCall.name,
                  query: chunk.toolCall.input.query || `${chunk.toolCall.input.owner}/${chunk.toolCall.input.repo}`,
                });
              }
              break;
            case "error":
              send("error", { message: chunk.content });
              break;
            case "done": {
              const suggestions: RepoSuggestion[] = repoCollector.map((repo) => {
                const repoMention = extractRepoReasoning(accumulatedText, repo.fullName, repo.name);
                return {
                  repo: {
                    githubId: 0,
                    fullName: repo.fullName,
                    name: repo.name,
                    owner: repo.owner,
                    description: repo.description,
                    url: repo.url,
                    language: repo.language,
                    stargazersCount: repo.stargazersCount,
                    forksCount: repo.forksCount,
                  },
                  why: repoMention || repo.description || "",
                  relevanceScore: 0,
                  relevantFeatures: repo.topics.slice(0, 5),
                };
              });

              if (suggestions.length > 0) {
                send("repos", { suggestions });
              }

              const assistantMessage = await prisma.chatMessage.create({
                data: {
                  sessionId,
                  role: "assistant",
                  content: accumulatedText,
                  repoResults: suggestions.length > 0 ? JSON.stringify(suggestions) : null,
                },
              });

              if (chunk.usage) {
                await logUsage({
                  feature: "scout-stream",
                  provider: aiSettings.provider,
                  model: aiSettings.model,
                  inputTokens: chunk.usage.inputTokens,
                  outputTokens: chunk.usage.outputTokens,
                });
              }

              send("done", {
                messageId: assistantMessage.id,
                usage: chunk.usage || null,
              });
              break;
            }
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Stream failed";
        send("error", { message });
      } finally {
        clearTimeout(overallTimeout);
        controller.close();
      }
    },
    cancel() {
      abortController.abort();
      clearTimeout(overallTimeout);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}

/**
 * Extract the paragraph/sentence where the AI discusses a specific repo.
 */
function extractRepoReasoning(
  text: string,
  fullName: string,
  shortName: string
): string | null {
  const paragraphs = text.split(/\n\n+/);

  for (const para of paragraphs) {
    if (para.includes(fullName) || para.includes(shortName)) {
      const cleaned = para.replace(/[*#_`]/g, "").trim();
      return cleaned.length > 300 ? cleaned.slice(0, 297) + "..." : cleaned;
    }
  }

  return null;
}
