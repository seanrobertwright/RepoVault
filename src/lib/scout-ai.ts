import { NormalizedRepo } from "./github";
import { getAISettings } from "./ai/ai-settings";
import { createAIProvider } from "./ai/provider-factory";
import { logUsage } from "./ai/usage-tracker";
import { prisma } from "./prisma";

export interface RepoSuggestion {
  repo: {
    githubId: number;
    fullName: string;
    name: string;
    owner: string;
    description: string | null;
    url: string;
    language: string | null;
    stargazersCount: number;
    forksCount: number;
  };
  why: string;
  relevanceScore: number;
  relevantFeatures: string[];
}

export interface ScoutResponse {
  message: string;
  suggestions: RepoSuggestion[];
  followUpQuestion?: string;
}

export interface UserContext {
  repos: Array<{
    fullName: string;
    language: string | null;
    tags: string[];
    source: string;
  }>;
  feedback?: Array<{ repoFullName: string; feedback: 'up' | 'down' }>;
  recentlyViewed?: string[];   // fullNames of recently viewed/starred/compared repos
}

/**
 * Fetch user repos + feedback from the database and assemble a UserContext.
 * The trending route can pass recentlyViewed fullNames for activity-weighted scoring.
 */
export async function buildUserContext(
  userId: string,
  options?: { includeRecentlyViewed?: string[] }
): Promise<{ userContext: UserContext; userRepos: Array<{ fullName: string; language: string | null; description: string | null; source: string; repoTags: Array<{ tag: { name: string } }> }> }> {
  const [userRepos, feedbackRecords] = await Promise.all([
    prisma.repo.findMany({
      where: { userId },
      select: {
        fullName: true,
        language: true,
        description: true,
        source: true,
        repoTags: { include: { tag: { select: { name: true } } } },
      },
    }),
    prisma.recommendationFeedback.findMany({
      where: { userId },
      select: { repoFullName: true, feedback: true },
    }),
  ]);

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
    ...(options?.includeRecentlyViewed ? { recentlyViewed: options.includeRecentlyViewed } : {}),
  };

  return { userContext, userRepos };
}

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
  // Weight recently viewed/starred/compared repos higher.
  // Repos whose language or topics match recently-interacted repos get a boost.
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

/**
 * Build GitHub search queries from the user's message.
 * Extracts technologies, patterns, and intent to create multiple targeted queries.
 */
export function buildSearchQueries(userMessage: string): string[] {
  const msg = userMessage.toLowerCase();
  const queries: string[] = [];

  // Extract known technologies/frameworks
  const techPatterns: Record<string, string[]> = {
    react: ["react", "reactjs"],
    vue: ["vue", "vuejs", "vue.js"],
    angular: ["angular"],
    svelte: ["svelte", "sveltekit"],
    nextjs: ["next.js", "nextjs", "next js"],
    nuxt: ["nuxt", "nuxtjs"],
    typescript: ["typescript", "ts"],
    python: ["python"],
    rust: ["rust"],
    go: ["golang", " go "],
    node: ["node", "nodejs", "node.js"],
    deno: ["deno"],
    django: ["django"],
    flask: ["flask"],
    fastapi: ["fastapi", "fast api"],
    express: ["express", "expressjs"],
    graphql: ["graphql", "gql"],
    websocket: ["websocket", "websockets", "ws", "socket.io", "real-time", "realtime"],
    docker: ["docker", "container"],
    kubernetes: ["kubernetes", "k8s"],
    terraform: ["terraform"],
    tailwind: ["tailwind", "tailwindcss"],
    prisma: ["prisma"],
    mongodb: ["mongodb", "mongo"],
    postgresql: ["postgresql", "postgres"],
    redis: ["redis"],
    supabase: ["supabase"],
    firebase: ["firebase"],
    stripe: ["stripe", "payment"],
    auth: ["authentication", "auth", "oauth", "jwt"],
    ai: ["ai", "machine learning", "ml", "llm", "gpt", "openai", "langchain"],
    dashboard: ["dashboard", "admin panel", "admin"],
    ecommerce: ["ecommerce", "e-commerce", "shop", "store"],
    chat: ["chat", "messaging"],
    api: ["api", "rest api", "restful"],
    cli: ["cli", "command line", "terminal"],
    mobile: ["mobile", "react native", "flutter", "ionic"],
  };

  const detectedTechs: string[] = [];
  for (const [tech, patterns] of Object.entries(techPatterns)) {
    for (const pattern of patterns) {
      if (msg.includes(pattern)) {
        detectedTechs.push(tech);
        break;
      }
    }
  }

  // Build primary query from detected technologies
  if (detectedTechs.length > 0) {
    queries.push(detectedTechs.slice(0, 4).join(" ") + " stars:>50");

    for (const tech of detectedTechs.slice(0, 3)) {
      queries.push(`${tech} template starter stars:>100`);
    }

    if (detectedTechs.length >= 2) {
      queries.push(`${detectedTechs[0]} ${detectedTechs[1]} example stars:>50`);
    }
  }

  // Extract project type keywords
  const projectTypes = [
    "dashboard", "portfolio", "blog", "ecommerce", "chat", "todo",
    "crm", "saas", "landing page", "template", "boilerplate", "starter",
    "clone", "app", "platform", "tool", "library", "framework",
  ];

  for (const ptype of projectTypes) {
    if (msg.includes(ptype)) {
      const techContext = detectedTechs.slice(0, 2).join(" ");
      queries.push(`${ptype} ${techContext} stars:>50`.trim());
    }
  }

  // Fallback: use key words from the message
  if (queries.length === 0) {
    const words = msg
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 3 && !["want", "build", "make", "create", "need", "like", "using", "with", "that", "this", "have", "from", "would", "could", "should"].includes(w));
    if (words.length > 0) {
      queries.push(words.slice(0, 5).join(" ") + " stars:>20");
    }
  }

  const unique = [...new Set(queries)];
  return unique.slice(0, 5);
}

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
4. Practical utility — prefer production-ready tools over toy projects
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
