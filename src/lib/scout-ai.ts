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
 * Generate a scout response using the Python AI Agent at localhost:8008.
 * Falls back to a keyword-scoring system if the agent is unavailable.
 */
export async function generateScoutResponse(
  userMessage: string,
  repos: NormalizedRepo[],
  conversationHistory: { role: string; content: string }[]
): Promise<ScoutResponse> {
  try {
    return await generatePythonAgentResponse(userMessage, repos);
  } catch (error) {
    console.warn("Python AI Agent unavailable, using fallback scoring:", error);
    return generateFallbackResponse(userMessage, repos);
  }
}

/**
 * Call the Python AI Agent at localhost:8008 to analyze repos
 * and generate intelligent recommendations with reasons.
 */
async function generatePythonAgentResponse(
  userMessage: string,
  repos: NormalizedRepo[]
): Promise<ScoutResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120000); // 2 min timeout

  const pythonRes = await fetch("http://127.0.0.1:8008/api/recommendations", {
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
    .map((rec: any) => {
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
  repos: NormalizedRepo[]
): ScoutResponse {
  const msg = userMessage.toLowerCase();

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
    .slice(0, 6);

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

  const techMentions = msg.match(/react|vue|angular|next\.?js|typescript|python|rust|go|node|django|flask|express|tailwind/gi) || [];
  const techStr = techMentions.length > 0 ? techMentions.join(", ") : "your tech stack";

  let message = suggestions.length > 0
    ? `I found ${suggestions.length} repositories that look relevant to ${techStr}. (Note: AI agent is offline — using keyword matching as fallback.)`
    : `I searched GitHub but couldn't find strong matches. Try describing your project with more specific technologies.`;

  return {
    message,
    suggestions,
    followUpQuestion: "Would you like me to search for more specific aspects of your project?",
  };
}
