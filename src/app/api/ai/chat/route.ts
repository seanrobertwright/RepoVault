import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { getAISettings } from "@/lib/ai/ai-settings";
import { createAIProvider } from "@/lib/ai/provider-factory";
import { logUsage } from "@/lib/ai/usage-tracker";
import { startActiveObservation, propagateAttributes } from "@langfuse/tracing";
import type { Message } from "@/lib/ai/types";

export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { feature, messages, options } = (await request.json()) as {
    feature: string;
    messages: Message[];
    options?: { maxTokens?: number; temperature?: number };
  };

  if (!feature || !messages?.length) {
    return NextResponse.json({ error: "feature and messages required" }, { status: 400 });
  }

  const settings = await getAISettings();
  if (!settings.isConfigured) {
    return NextResponse.json({ error: "AI not configured. Set up a provider in Settings > AI." }, { status: 400 });
  }

  // Check feature toggle
  if (settings.features[feature] === false) {
    return NextResponse.json({ error: `Feature "${feature}" is disabled` }, { status: 400 });
  }

  const provider = await createAIProvider(settings);
  if (!provider) {
    return NextResponse.json({ error: "Failed to initialize AI provider" }, { status: 500 });
  }

  return startActiveObservation(`ai-chat-${feature}`, async (span) => {
    const lastUserMessage = messages.filter((m) => m.role === "user").pop();
    span.update({ input: lastUserMessage?.content });

    return propagateAttributes(
      {
        userId: session.user.id,
        tags: [feature, settings.provider],
        metadata: { provider: settings.provider, model: settings.model },
      },
      async () => {
        try {
          const response = await provider.chat(messages, {
            maxTokens: options?.maxTokens ?? 4096,
            temperature: options?.temperature ?? 0.3,
          });

          await logUsage({
            feature,
            provider: settings.provider,
            model: response.model,
            inputTokens: response.usage.inputTokens,
            outputTokens: response.usage.outputTokens,
          });

          span.update({ output: response.content });

          return NextResponse.json({
            content: response.content,
            model: response.model,
            usage: response.usage,
          });
        } catch (error) {
          span.update({
            output: error instanceof Error ? error.message : "AI request failed",
          });
          return NextResponse.json(
            { error: error instanceof Error ? error.message : "AI request failed" },
            { status: 500 }
          );
        }
      }
    );
  });
}
