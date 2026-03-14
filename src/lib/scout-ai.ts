import { NormalizedRepo } from "./github";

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
    // Main combined query
    queries.push(detectedTechs.slice(0, 4).join(" ") + " stars:>50");

    // Individual tech queries with higher star threshold for quality
    for (const tech of detectedTechs.slice(0, 3)) {
      queries.push(`${tech} template starter stars:>100`);
    }

    // Pair combinations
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

  // Deduplicate and limit
  const unique = [...new Set(queries)];
  return unique.slice(0, 5);
}

/**
 * Generate an AI response using the Anthropic Claude API.
 * Falls back to a mock response if ANTHROPIC_API_KEY is not set.
 */
export async function generateScoutResponse(
  userMessage: string,
  repos: NormalizedRepo[],
  conversationHistory: { role: string; content: string }[]
): Promise<ScoutResponse> {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (apiKey) {
    return generateClaudeResponse(apiKey, userMessage, repos, conversationHistory);
  }

  return generateMockResponse(userMessage, repos);
}

async function generateClaudeResponse(
  apiKey: string,
  userMessage: string,
  repos: NormalizedRepo[],
  conversationHistory: { role: string; content: string }[]
): Promise<ScoutResponse> {
  const repoSummaries = repos.map((r, i) => (
    `${i + 1}. ${r.fullName} - ${r.description || "No description"} | Language: ${r.language || "N/A"} | Stars: ${r.stargazersCount} | Forks: ${r.forksCount}`
  )).join("\n");

  const systemPrompt = `You are RepoVault's AI Scout - a helpful assistant that finds GitHub repositories relevant to what users want to build. You have a cyberpunk personality - be enthusiastic but concise.

When given search results, analyze each repo and explain specifically WHY it's relevant to the user's project idea. Focus on practical value: starter code, examples, libraries they can use, architectural patterns to learn from.

Respond in valid JSON with this exact structure:
{
  "message": "Your conversational response text explaining your findings",
  "suggestions": [
    {
      "repoIndex": <number, 0-based index into the repos list>,
      "why": "Specific explanation of why this repo is relevant",
      "relevanceScore": <1-10>,
      "relevantFeatures": ["feature1", "feature2"]
    }
  ],
  "followUpQuestion": "Optional follow-up question to refine results"
}

Only include repos that are genuinely relevant (score >= 5). Limit to top 6 suggestions max.`;

  const messages = [
    ...conversationHistory.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
    {
      role: "user" as const,
      content: `User's request: "${userMessage}"\n\nGitHub search results:\n${repoSummaries}\n\nAnalyze these repos and provide recommendations.`,
    },
  ];

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 2048,
        system: systemPrompt,
        messages,
      }),
    });

    if (!response.ok) {
      console.error("Claude API error:", response.status, response.statusText);
      return generateMockResponse(userMessage, repos);
    }

    const data = await response.json();
    const text = data.content?.[0]?.text || "";

    // Parse JSON from Claude's response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return generateMockResponse(userMessage, repos);
    }

    const parsed = JSON.parse(jsonMatch[0]);

    const suggestions: RepoSuggestion[] = (parsed.suggestions || [])
      .filter((s: any) => s.repoIndex >= 0 && s.repoIndex < repos.length)
      .map((s: any) => ({
        repo: {
          githubId: repos[s.repoIndex].githubId,
          fullName: repos[s.repoIndex].fullName,
          name: repos[s.repoIndex].name,
          owner: repos[s.repoIndex].owner,
          description: repos[s.repoIndex].description,
          url: repos[s.repoIndex].url,
          language: repos[s.repoIndex].language,
          stargazersCount: repos[s.repoIndex].stargazersCount,
          forksCount: repos[s.repoIndex].forksCount,
        },
        why: s.why,
        relevanceScore: s.relevanceScore,
        relevantFeatures: s.relevantFeatures || [],
      }));

    return {
      message: parsed.message || "Here are some relevant repositories I found.",
      suggestions,
      followUpQuestion: parsed.followUpQuestion,
    };
  } catch (error) {
    console.error("Claude API call failed:", error);
    return generateMockResponse(userMessage, repos);
  }
}

/**
 * Generate a mock AI response by intelligently analyzing the repos
 * and the user's query to produce relevant recommendations.
 */
function generateMockResponse(
  userMessage: string,
  repos: NormalizedRepo[]
): ScoutResponse {
  const msg = userMessage.toLowerCase();

  // Score repos based on relevance to the user's message
  const scoredRepos = repos.map((repo) => {
    let score = 0;
    const reasons: string[] = [];
    const features: string[] = [];

    const repoText = `${repo.fullName} ${repo.description || ""} ${repo.language || ""}`.toLowerCase();

    // Check for keyword overlap
    const userWords = msg.split(/\s+/).filter((w) => w.length > 3);
    for (const word of userWords) {
      if (repoText.includes(word)) {
        score += 2;
      }
    }

    // High star count is a quality signal
    if (repo.stargazersCount > 10000) {
      score += 3;
      features.push("Widely adopted with " + repo.stargazersCount.toLocaleString() + "+ stars");
    } else if (repo.stargazersCount > 1000) {
      score += 2;
      features.push("Well-established project");
    } else if (repo.stargazersCount > 100) {
      score += 1;
    }

    // Language match
    if (repo.language) {
      const lang = repo.language.toLowerCase();
      if (msg.includes(lang) || msg.includes("typescript") && lang === "typescript" || msg.includes("javascript") && lang === "javascript") {
        score += 2;
        reasons.push(`Written in ${repo.language}, matching your tech stack preferences`);
      }
    }

    // Description relevance
    const desc = (repo.description || "").toLowerCase();
    if (desc.includes("template") || desc.includes("starter") || desc.includes("boilerplate")) {
      score += 2;
      features.push("Starter template / boilerplate");
    }
    if (desc.includes("example") || desc.includes("demo")) {
      score += 1;
      features.push("Includes examples/demos");
    }

    // Active development signal
    if (repo.forksCount > 100) {
      features.push("Active community with " + repo.forksCount.toLocaleString() + " forks");
    }

    // Build the why explanation
    let why = "";
    if (reasons.length > 0) {
      why = reasons.join(". ") + ". ";
    }

    if (repo.description) {
      why += `This project provides ${repo.description.toLowerCase()}`;
      if (repo.description.length < 100) {
        why += ", which could serve as a reference implementation or building block for your project";
      }
      why += ".";
    } else {
      why += `${repo.fullName} is a popular ${repo.language || "open-source"} project that could provide useful patterns and code for your build.`;
    }

    return {
      repo,
      score: Math.min(score, 10),
      why,
      features: features.length > 0 ? features : ["Open source codebase"],
    };
  });

  // Sort by score and take top suggestions
  const topRepos = scoredRepos
    .filter((r) => r.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  // If no good matches, take top by stars
  if (topRepos.length === 0 && repos.length > 0) {
    const byStars = [...scoredRepos].sort((a, b) => b.repo.stargazersCount - a.repo.stargazersCount).slice(0, 4);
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

  // Generate conversational message
  const techMentions = msg.match(/react|vue|angular|next\.?js|typescript|python|rust|go|node|django|flask|express|tailwind/gi) || [];
  const techStr = techMentions.length > 0 ? techMentions.join(", ") : "your tech stack";

  let message = "";
  if (suggestions.length > 0) {
    message = `I scanned GitHub and found ${suggestions.length} repositories that look relevant to your project. `;
    if (techMentions.length > 0) {
      message += `I focused on projects using ${techStr} that could give you a head start. `;
    }
    message += `Here are my top picks, sorted by relevance:`;
  } else {
    message = `I searched GitHub but couldn't find strong matches for your specific request. Try describing your project with more specific technologies or features, and I'll search again.`;
  }

  // Generate a follow-up question
  const followUps = [
    "What database or backend are you planning to use?",
    "Are you looking for a full starter template, or specific libraries/components?",
    "Do you have any preferences on UI framework or styling approach?",
    "What's the scale you're targeting - personal project, startup MVP, or enterprise?",
    "Would you like me to search for more specific aspects of your project?",
    "Are there any specific features you want to prioritize?",
  ];
  const followUpQuestion = followUps[Math.floor(Math.random() * followUps.length)];

  return { message, suggestions, followUpQuestion };
}
