import { getAISettings } from "./ai-settings";
import { createAIProvider } from "./provider-factory";
import { logUsage } from "./usage-tracker";
import type { Message } from "./types";

export interface RepoInput {
  fullName: string;
  description: string | null;
  language: string | null;
}

export interface UserInterest {
  name: string;
  description: string | null;
  language: string | null;
  tags?: string[];
}

export interface Recommendation {
  fullName: string;
  reason: string;
}

export interface RecommendationResult {
  recommendations: Recommendation[];
  model: string;
  source: "ai-provider";
}

/**
 * Generate repository recommendations using the user's configured AI provider.
 * Throws if AI is not configured or the provider fails.
 */
export async function generateAIRecommendations(
  userInterests: UserInterest[],
  trendingRepos: RepoInput[],
  limit: number = 5
): Promise<RecommendationResult> {
  const settings = await getAISettings();
  if (!settings.isConfigured) {
    throw new Error("AI not configured");
  }

  const provider = await createAIProvider(settings);
  if (!provider) {
    throw new Error("Failed to initialize AI provider");
  }

  const messages: Message[] = [
    {
      role: "system",
      content: `You are a JSON API that recommends GitHub repositories. You MUST respond with ONLY valid JSON, no other text.

OUTPUT FORMAT:
{"recommendations": [{"fullName": "owner/repo", "reason": "A personalized 2-sentence explanation."}]}

RULES:
- Recommend exactly ${limit} repositories from the TRENDING list
- Each "fullName" must exactly match one from the trending list
- Each "reason" should reference the user's interests and explain relevance
- Respond with ONLY the JSON object — no markdown, no explanation`,
    },
    {
      role: "user",
      content: `MY REPOSITORIES:
${JSON.stringify(userInterests, null, 2)}

TRENDING REPOSITORIES TO CHOOSE FROM:
${JSON.stringify(trendingRepos, null, 2)}`,
    },
  ];

  const response = await provider.chat(messages, {
    temperature: 0.3,
    maxTokens: 4096,
  });

  await logUsage({
    feature: "recommendations",
    provider: settings.provider,
    model: response.model,
    inputTokens: response.usage.inputTokens,
    outputTokens: response.usage.outputTokens,
  });

  const parsed = extractJSON(response.content);

  return {
    recommendations: parsed.recommendations || [],
    model: response.model,
    source: "ai-provider",
  };
}

function extractJSON(text: string): { recommendations: Recommendation[] } {
  let cleaned = text.trim();

  // Strip markdown code fences
  if (cleaned.startsWith("```json")) cleaned = cleaned.slice(7);
  else if (cleaned.startsWith("```")) cleaned = cleaned.slice(3);
  if (cleaned.endsWith("```")) cleaned = cleaned.slice(0, -3);
  cleaned = cleaned.trim();

  // Try direct parse
  try {
    return JSON.parse(cleaned);
  } catch {
    // Try to find JSON object in text
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        // fall through
      }
    }
  }

  throw new Error(`Failed to parse AI response as JSON: ${cleaned.slice(0, 200)}`);
}
