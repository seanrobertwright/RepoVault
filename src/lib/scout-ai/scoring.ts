import type { NormalizedRepo } from "../github";
import type { UserContext } from "./types";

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
