import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { cachedGitHubFetch } from "@/lib/github-cache";

export async function GET(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const owner = request.nextUrl.searchParams.get("owner");
    const repo = request.nextUrl.searchParams.get("repo");
    if (!owner || !repo) {
      return NextResponse.json(
        { error: "owner and repo parameters required" },
        { status: 400 }
      );
    }

    const state = request.nextUrl.searchParams.get("state") || "open";
    const page = request.nextUrl.searchParams.get("page") || "1";
    const perPage = request.nextUrl.searchParams.get("per_page") || "25";

    const url = `https://api.github.com/repos/${owner}/${repo}/issues?state=${state}&per_page=${perPage}&page=${page}&sort=updated&direction=desc`;

    const result = await cachedGitHubFetch(url, session.accessToken);

    // GitHub's issues endpoint includes pull requests — filter them out
    const filtered = (result.data as Array<Record<string, unknown>>).filter(
      (item) => !item.pull_request
    );

    return NextResponse.json({
      items: filtered,
      hasMore: result.hasMore,
      rateLimitRemaining: result.rateLimitRemaining,
      rateLimitReset: result.rateLimitReset,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return NextResponse.json(
        { error: "Repository not found", items: [] },
        { status: 404 }
      );
    }
    if (status === 429) {
      return NextResponse.json(
        { error: "Rate limit exceeded" },
        { status: 429 }
      );
    }
    console.error("GET /api/github/issues error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
