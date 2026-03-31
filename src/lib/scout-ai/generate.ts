import type { NormalizedRepo } from "../github";
import { getAISettings } from "../ai/ai-settings";
import { createAIProvider } from "../ai/provider-factory";
import { logUsage } from "../ai/usage-tracker";
import type { RepoSuggestion, ScoutResponse, UserContext } from "./types";
import { calculateRelevanceScore } from "./scoring";

/**
 * Generate a scout response using the Python AI Agent.
 * Falls back to a keyword-scoring system if the agent is unavailable.
 */
export async function generateScoutResponse(
  userMessage: string,
  repos: NormalizedRepo[],
  conversationHistory: { role: string; content: string }[],
  userContext?: UserContext,
  minRepos: number = 5
): Promise<ScoutResponse> {
  try {
    const response = await generatePythonAgentResponse(userMessage, repos);
    // Ensure minimum results from python agent response
    if (response.suggestions.length < minRepos && repos.length > response.suggestions.length) {
      const existingIds = new Set(response.suggestions.map(s => s.repo.githubId));
      const fallback = generateFallbackResponse(userMessage, repos, userContext);
      for (const s of fallback.suggestions) {
        if (!existingIds.has(s.repo.githubId) && response.suggestions.length < minRepos) {
          response.suggestions.push(s);
          existingIds.add(s.repo.githubId);
        }
      }
    }
    return response;
  } catch (error) {
    console.warn("Python AI Agent unavailable, using fallback scoring:", error);
    return generateFallbackResponse(userMessage, repos, userContext, minRepos);
  }
}

/**
 * Call the Python AI Agent to analyze repos
 * and generate intelligent recommendations with reasons.
 */
async function generatePythonAgentResponse(
  userMessage: string,
  repos: NormalizedRepo[]
): Promise<ScoutResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120000); // 2 min timeout

  const pythonRes = await fetch(`${process.env.PYTHON_AGENT_URL}/api/recommendations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      userInterests: [
        {
          name: "user-query",
          description: userMessage,
          language: null,
          tags: [],
        },
      ],
      trendingRepos: repos.map((r) => ({
        fullName: r.fullName,
        description: r.description,
        language: r.language,
      })),
    }),
    signal: controller.signal,
  });

  clearTimeout(timeoutId);

  if (!pythonRes.ok) {
    throw new Error(`Python AI Agent error: ${pythonRes.status} ${pythonRes.statusText}`);
  }

  const data = await pythonRes.json();
  const recommendations = data.recommendations || [];

  // Match recommendations back to full repo data
  const suggestions: RepoSuggestion[] = recommendations
    .map((rec: { fullName: string; reason?: string; score?: number }) => {
      const matchedRepo = repos.find((r) => r.fullName === rec.fullName);
      if (!matchedRepo) return null;
      return {
        repo: {
          githubId: matchedRepo.githubId,
          fullName: matchedRepo.fullName,
          name: matchedRepo.name,
          owner: matchedRepo.owner,
          description: matchedRepo.description,
          url: matchedRepo.url,
          language: matchedRepo.language,
          stargazersCount: matchedRepo.stargazersCount,
          forksCount: matchedRepo.forksCount,
        },
        why: rec.reason || "Recommended by AI analysis.",
        relevanceScore: 8,
        relevantFeatures: [
          matchedRepo.language ? `Written in ${matchedRepo.language}` : "Open source",
          matchedRepo.stargazersCount > 1000
            ? `${matchedRepo.stargazersCount.toLocaleString()} stars`
            : "Growing project",
        ],
      };
    })
    .filter(Boolean) as RepoSuggestion[];

  const techMentions =
    userMessage.match(
      /react|vue|angular|next\.?js|typescript|python|rust|go|node|django|flask|express|tailwind/gi
    ) || [];
  const techStr = techMentions.length > 0 ? techMentions.join(", ") : "your requirements";

  const message =
    suggestions.length > 0
      ? `I analyzed ${repos.length} GitHub repositories through the AI agent and found ${suggestions.length} that are highly relevant to ${techStr}. Here are my recommendations:`
      : `I searched GitHub but the AI agent couldn't find strong matches for your request. Try being more specific about the technologies or features you need.`;

  const followUps = [
    "What database or backend are you planning to use?",
    "Are you looking for a full starter template, or specific libraries/components?",
    "Do you have any preferences on UI framework or styling approach?",
    "What's the scale you're targeting - personal project, startup MVP, or enterprise?",
    "Would you like me to search for more specific aspects of your project?",
    "Are there any specific features you want to prioritize?",
  ];

  return {
    message,
    suggestions,
    followUpQuestion: followUps[Math.floor(Math.random() * followUps.length)],
  };
}

/**
 * Fallback: score repos by keyword matching when the Python agent is unavailable.
 */
function generateFallbackResponse(
  userMessage: string,
  repos: NormalizedRepo[],
  userContext?: UserContext,
  minRepos: number = 5
): ScoutResponse {
  const msg = userMessage.toLowerCase();

  // When userContext is available, use multi-factor relevance scoring
  if (userContext) {
    const scoredRepos = repos.map((repo) => {
      const { score, reason } = calculateRelevanceScore(repo, userContext);
      return {
        repo,
        score,
        why: reason,
        features: [
          repo.language ? `Written in ${repo.language}` : "Open source",
          repo.stargazersCount > 1000
            ? `${repo.stargazersCount.toLocaleString()} stars`
            : "Growing project",
        ],
      };
    });

    const topRepos = scoredRepos
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(minRepos, 6));

    const suggestions: RepoSuggestion[] = topRepos.map((r) => ({
      repo: {
        githubId: r.repo.githubId,
        fullName: r.repo.fullName,
        name: r.repo.name,
        owner: r.repo.owner,
        description: r.repo.description,
        url: r.repo.url,
        language: r.repo.language,
        stargazersCount: r.repo.stargazersCount,
        forksCount: r.repo.forksCount,
      },
      why: r.why,
      relevanceScore: r.score,
      relevantFeatures: r.features,
    }));

    const techMentions = msg.match(/react|vue|angular|next\.?js|typescript|python|rust|go|node|django|flask|express|tailwind/gi) || [];
    const techStr = techMentions.length > 0 ? techMentions.join(", ") : "your tech stack";

    return {
      message: suggestions.length > 0
        ? `I found ${suggestions.length} repositories that look relevant to ${techStr}. (Note: AI agent is offline — using personalized scoring as fallback.)`
        : `I searched GitHub but couldn't find strong matches. Try describing your project with more specific technologies.`,
      suggestions,
      followUpQuestion: "Would you like me to search for more specific aspects of your project?",
    };
  }

  // Original keyword-based scoring when no userContext
  const scoredRepos = repos.map((repo) => {
    let score = 0;
    const reasons: string[] = [];
    const features: string[] = [];

    const repoText = `${repo.fullName} ${repo.description || ""} ${repo.language || ""}`.toLowerCase();

    const userWords = msg.split(/\s+/).filter((w) => w.length > 3);
    for (const word of userWords) {
      if (repoText.includes(word)) {
        score += 2;
      }
    }

    if (repo.stargazersCount > 10000) {
      score += 3;
      features.push("Widely adopted with " + repo.stargazersCount.toLocaleString() + "+ stars");
    } else if (repo.stargazersCount > 1000) {
      score += 2;
      features.push("Well-established project");
    } else if (repo.stargazersCount > 100) {
      score += 1;
    }

    if (repo.language) {
      const lang = repo.language.toLowerCase();
      if (msg.includes(lang)) {
        score += 2;
        reasons.push(`Written in ${repo.language}, matching your tech stack`);
      }
    }

    const desc = (repo.description || "").toLowerCase();
    if (desc.includes("template") || desc.includes("starter") || desc.includes("boilerplate")) {
      score += 2;
      features.push("Starter template / boilerplate");
    }
    if (desc.includes("example") || desc.includes("demo")) {
      score += 1;
      features.push("Includes examples/demos");
    }

    if (repo.forksCount > 100) {
      features.push("Active community with " + repo.forksCount.toLocaleString() + " forks");
    }

    let why = "";
    if (reasons.length > 0) {
      why = reasons.join(". ") + ". ";
    }
    if (repo.description) {
      why += `This project provides ${repo.description.toLowerCase()}`;
      if (repo.description.length < 100) {
        why += ", which could serve as a reference for your project";
      }
      why += ".";
    } else {
      why += `${repo.fullName} is a popular ${repo.language || "open-source"} project that could provide useful patterns for your build.`;
    }

    return { repo, score: Math.min(score, 10), why, features: features.length > 0 ? features : ["Open source codebase"] };
  });

  const topRepos = scoredRepos
    .filter((r) => r.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(minRepos, 6));

  if (topRepos.length < minRepos && repos.length > topRepos.length) {
    const existingIds = new Set(topRepos.map(r => r.repo.githubId));
    const byStars = [...scoredRepos]
      .filter(r => !existingIds.has(r.repo.githubId))
      .sort((a, b) => b.repo.stargazersCount - a.repo.stargazersCount)
      .slice(0, minRepos - topRepos.length);
    topRepos.push(...byStars);
  }

  const suggestions: RepoSuggestion[] = topRepos.map((r) => ({
    repo: {
      githubId: r.repo.githubId,
      fullName: r.repo.fullName,
      name: r.repo.name,
      owner: r.repo.owner,
      description: r.repo.description,
      url: r.repo.url,
      language: r.repo.language,
      stargazersCount: r.repo.stargazersCount,
      forksCount: r.repo.forksCount,
    },
    why: r.why,
    relevanceScore: r.score,
    relevantFeatures: r.features,
  }));

  const techMentions = msg.match(/react|vue|angular|next\.?js|typescript|python|rust|go|node|django|flask|express|tailwind/gi) || [];
  const techStr = techMentions.length > 0 ? techMentions.join(", ") : "your tech stack";

  const message = suggestions.length > 0
    ? `I found ${suggestions.length} repositories that look relevant to ${techStr}. (Note: AI agent is offline — using keyword matching as fallback.)`
    : `I searched GitHub but couldn't find strong matches. Try describing your project with more specific technologies.`;

  return {
    message,
    suggestions,
    followUpQuestion: "Would you like me to search for more specific aspects of your project?",
  };
}

export async function getAIScoutRecommendations(
  userContext: UserContext,
  query: string
): Promise<ScoutResponse | null> {
  const settings = await getAISettings();
  if (!settings.isConfigured || settings.features.enhancedScout === false) {
    return null; // Fall back to keyword scoring
  }

  const provider = await createAIProvider(settings);
  if (!provider) return null;

  try {
    const response = await provider.chat([
      {
        role: "system",
        content: `You are an expert GitHub repository analyst and recommendation engine. Your job is to deeply analyze repositories and provide highly relevant, personalized recommendations.

## Analysis Framework
When evaluating repos, consider these signals:
- **Code quality indicators**: Star growth trajectory (not just count), contributor diversity (bus factor), documentation quality, test coverage presence, CI/CD setup
- **Practical utility**: Classify each repo — is it a tool, library, framework, tutorial, template, or reference implementation? Match the type to what the user likely needs.
- **Community health**: Recent commit activity, issue response time patterns, PR merge rate, release cadence
- **Stack compatibility**: How well does this integrate with the user's existing technology stack and workflow?

## Scoring Priorities
1. Direct relevance to the user's query intent (not just keyword matching)
2. Active maintenance and healthy community signals
3. Technology stack overlap with user's existing repos
4. Practical utility �� prefer production-ready tools over toy projects
5. Documentation quality — well-documented repos are more valuable

## User Experience Level
Infer the user's experience level from their repo collection:
- Few repos with common stacks = likely learning, suggest well-documented beginner-friendly repos
- Diverse repos across languages = experienced, suggest advanced/niche tools
- Many repos in one ecosystem = specialist, suggest deep ecosystem tools and emerging alternatives

## Response Format
Return strictly valid JSON with this structure:
{"message": "2-3 sentence intro explaining your analysis approach and key findings", "suggestions": [{"fullName": "owner/repo", "why": "Specific, detailed reason (2-3 sentences) explaining why this repo is relevant — reference concrete features, architecture patterns, or community signals", "relevanceScore": 0.9}], "followUpQuestion": "A thoughtful question that helps narrow down recommendations further"}

Order suggestions by relevance. Provide specific, actionable reasons — never generic praise. Each "why" should mention at least one concrete feature or signal.`,
      },
      {
        role: "user",
        content: `User's repos: ${userContext.repos.slice(0, 20).map(r => r.fullName).join(", ")}\n\nLanguages: ${[...new Set(userContext.repos.map(r => r.language).filter(Boolean))].join(", ")}\n\nQuery: ${query}`,
      },
    ], { temperature: 0.5, maxTokens: 2000 });

    await logUsage({
      feature: "enhancedScout",
      provider: settings.provider,
      model: response.model,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
    });

    return JSON.parse(response.content);
  } catch {
    return null;
  }
}
