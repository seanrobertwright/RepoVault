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
    if (status === 403) return NextResponse.json({ error: "Search rate limit exceeded" }, { status: 429 });
    throw error;
  }
});
