import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

const VALID_ENDPOINTS = ["repositories", "code", "issues", "users", "commits"];

export const GET = withGitHubSession(async (req, octokit) => {
  const endpoint = req.nextUrl.searchParams.get("endpoint");
  const q = req.nextUrl.searchParams.get("q");
  const page = req.nextUrl.searchParams.get("page") || "1";
  const perPage = req.nextUrl.searchParams.get("per_page") || "20";

  if (!endpoint || !VALID_ENDPOINTS.includes(endpoint)) {
    return NextResponse.json({ error: `Invalid endpoint. Must be one of: ${VALID_ENDPOINTS.join(", ")}` }, { status: 400 });
  }
  if (!q) return NextResponse.json({ error: "q parameter required" }, { status: 400 });

  try {
    const response = await octokit.request("GET /search/{endpoint}", {
      endpoint, q, page: parseInt(page, 10), per_page: parseInt(perPage, 10),
    });
    return NextResponse.json({
      totalCount: response.data.total_count,
      incompleteResults: response.data.incomplete_results,
      items: response.data.items,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 422) return NextResponse.json({ error: "Invalid search query" }, { status: 422 });
    // FOUND-05: forward { rateLimited, resetAt } on a 403/429 rate limit so the
    // search Repositories tab renders the chart-4 countdown notice instead of a
    // generic red error. This route drives Octokit directly (not the github.ts
    // searchGitHubRepos helper), so resetAt is read from the Octokit error's
    // x-ratelimit-reset response header (epoch SECONDS — the UI does *1000).
    // Status 200 keeps the react-query hook on the resolved path so it can read
    // data.rateLimited (a 4xx would surface as a generic "Search failed").
    if (status === 403 || status === 429) {
      const headers = (error as { response?: { headers?: Record<string, string> } })
        .response?.headers;
      const resetHeader = headers?.["x-ratelimit-reset"];
      const resetAt = resetHeader ? Number(resetHeader) : undefined;
      return NextResponse.json({ rateLimited: true, resetAt });
    }
    throw error;
  }
});
