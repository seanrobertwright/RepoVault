import type { ToolDefinition, ToolExecutor } from "@/lib/ai/types";
import { webSearch } from "./tools/web-search";
import { githubSearch } from "./tools/github-search";
import { githubRepoInfo } from "./tools/github-repo-info";
import type { GitHubRepoDetail } from "./tools/types";

export const SCOUT_TOOLS: ToolDefinition[] = [
  {
    name: "web_search",
    description:
      "Search the web for GitHub repositories, blog posts, awesome-lists, and developer discussions. Use this for broad discovery — it finds repos mentioned in articles, Reddit, HN, etc. that may not rank well in GitHub's own search.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search query, e.g. 'best Python RAG frameworks 2026 github'",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "github_search",
    description:
      "Search GitHub repositories directly. Use this for targeted searches with language and star filters. Good fallback when web search is unavailable.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
        language: { type: "string", description: "Filter by programming language" },
        minStars: { type: "number", description: "Minimum star count" },
      },
      required: ["query"],
    },
  },
  {
    name: "github_repo_info",
    description:
      "Get detailed information about a specific GitHub repository. Use this to fetch full data (stars, license, activity, topics) for repos you want to recommend.",
    inputSchema: {
      type: "object",
      properties: {
        owner: { type: "string", description: "Repository owner (e.g. 'facebook')" },
        repo: { type: "string", description: "Repository name (e.g. 'react')" },
      },
      required: ["owner", "repo"],
    },
  },
];

export function createToolExecutor(
  githubToken: string,
  repoCollector: GitHubRepoDetail[]
): ToolExecutor {
  return async (name, input, signal) => {
    switch (name) {
      case "web_search": {
        const result = await webSearch(input.query as string, signal);
        if (!result.success) return JSON.stringify({ error: result.error });
        return JSON.stringify(result.data);
      }
      case "github_search": {
        const result = await githubSearch(
          input.query as string,
          githubToken,
          { language: input.language as string, minStars: input.minStars as number },
          signal
        );
        if (!result.success) return JSON.stringify({ error: result.error });
        return JSON.stringify(result.data);
      }
      case "github_repo_info": {
        const result = await githubRepoInfo(
          input.owner as string,
          input.repo as string,
          githubToken,
          signal
        );
        if (!result.success) return JSON.stringify({ error: result.error });
        repoCollector.push(result.data as GitHubRepoDetail);
        return JSON.stringify(result.data);
      }
      default:
        return JSON.stringify({ error: `Unknown tool: ${name}` });
    }
  };
}
