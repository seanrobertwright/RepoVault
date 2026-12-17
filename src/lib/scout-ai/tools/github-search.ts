import type { GitHubSearchResult, ToolResult } from "./types";
import { fetchFromGitHub } from "@/lib/github-client";

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 10_000;

export async function githubSearch(
  query: string,
  token: string,
  options?: { language?: string; minStars?: number },
  signal?: AbortSignal
): Promise<ToolResult> {
  try {
    let q = query;
    if (options?.language) q += ` language:${options.language}`;
    if (options?.minStars) q += ` stars:>=${options.minStars}`;

    const url = new URL("/search/repositories", GITHUB_API);
    url.searchParams.set("q", q);
    url.searchParams.set("sort", "stars");
    url.searchParams.set("order", "desc");
    url.searchParams.set("per_page", "15");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    if (signal) signal.addEventListener("abort", () => controller.abort());

    const res = await fetchFromGitHub(url.toString(), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      return { success: false, error: `GitHub search returned ${res.status}` };
    }

    const json = await res.json();
    const results: GitHubSearchResult[] = (json.items || [])
      .slice(0, 15)
      .map((r: Record<string, unknown>) => ({
        fullName: r.full_name as string,
        name: r.name as string,
        owner: (r.owner as { login: string }).login,
        description: (r.description as string) || null,
        url: r.html_url as string,
        language: (r.language as string) || null,
        stargazersCount: r.stargazers_count as number,
        forksCount: r.forks_count as number,
        topics: (r.topics as string[]) || [],
      }));

    return { success: true, data: results };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { success: false, error: "GitHub search timed out" };
    }
    return {
      success: false,
      error: `GitHub search failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
