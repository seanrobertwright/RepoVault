import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

export async function GET(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const fullName = request.nextUrl.searchParams.get("fullName");
    if (!fullName || typeof fullName !== "string") {
      return NextResponse.json(
        { error: "fullName parameter required" },
        { status: 400 }
      );
    }

    const response = await fetch(`https://api.github.com/repos/${fullName}`, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    if (
      response.status === 403 &&
      response.headers.get("x-ratelimit-remaining") === "0"
    ) {
      const resetHeader = response.headers.get("x-ratelimit-reset");
      return NextResponse.json(
        {
          error: "Rate limit exceeded",
          rateLimitReset: resetHeader ? Number(resetHeader) : undefined,
        },
        { status: 429 }
      );
    }

    if (!response.ok) {
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();

    // Shape to match CompareRepoData interface
    // Use "github:{fullName}" as synthetic ID for non-Prisma repos
    const repo = {
      id: `github:${data.full_name}`,
      name: data.name,
      owner: data.owner?.login || fullName.split("/")[0],
      fullName: data.full_name,
      description: data.description || null,
      language: data.language || null,
      stargazersCount: data.stargazers_count || 0,
      forksCount: data.forks_count || 0,
      openIssuesCount: data.open_issues_count || 0,
      isArchived: data.archived || false,
      isFork: data.fork || false,
      source: "github",
      url: data.html_url,
      homepage: data.homepage || null,
      lastActivityAt: data.pushed_at || null,
      latestRelease: null,
      latestReleaseAt: null,
      createdAt: data.created_at,
    };

    return NextResponse.json(repo);
  } catch (error) {
    console.error("GET /api/github/repo error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
