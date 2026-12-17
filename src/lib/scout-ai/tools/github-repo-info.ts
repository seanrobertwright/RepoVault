import type { GitHubRepoDetail, ToolResult } from "./types";
import { fetchFromGitHub } from "@/lib/github-client";

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 10_000;

export async function githubRepoInfo(
  owner: string,
  repo: string,
  token: string,
  signal?: AbortSignal
): Promise<ToolResult> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    if (signal) signal.addEventListener("abort", () => controller.abort());

    const res = await fetchFromGitHub(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      return { success: false, error: `GitHub repo info returned ${res.status}` };
    }

    const r = await res.json();
    const detail: GitHubRepoDetail = {
      fullName: r.full_name,
      name: r.name,
      owner: r.owner.login,
      description: r.description || null,
      url: r.html_url,
      language: r.language || null,
      stargazersCount: r.stargazers_count,
      forksCount: r.forks_count,
      topics: r.topics || [],
      license: r.license?.spdx_id || null,
      openIssuesCount: r.open_issues_count,
      lastCommitDate: r.pushed_at || null,
      createdAt: r.created_at,
      archived: r.archived,
    };

    return { success: true, data: detail };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { success: false, error: "GitHub repo info timed out" };
    }
    return {
      success: false,
      error: `GitHub repo info failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
