import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, githubReauthRequired, type SessionWithToken } from "@/lib/auth";
import { fetchFromGitHub } from "@/lib/github-client";

// GET /api/github/status?repos=owner/repo1,owner/repo2
// Returns star and fork status for each requested repo
export async function GET(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const accessToken = await getGitHubAccessToken(session.user.id);
    if (!accessToken) {
      return githubReauthRequired();
    }

    const reposParam = request.nextUrl.searchParams.get("repos");
    if (!reposParam || reposParam.trim() === "") {
      return NextResponse.json({});
    }

    const repos = reposParam.split(",").map((r) => r.trim());
    if (repos.length > 100) {
      return NextResponse.json(
        { error: "Too many repos (max 100)" },
        { status: 400 }
      );
    }
    const repoShape = /^[\w.-]+\/[\w.-]+$/;
    if (repos.some((r) => !repoShape.test(r))) {
      return NextResponse.json(
        { error: "Invalid repo identifier" },
        { status: 400 }
      );
    }
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/vnd.github.v3+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };

    let rateLimitReset: number | undefined;

    // Star checks — parallel via Promise.allSettled
    const starResults = await Promise.allSettled(
      repos.map(async (fullName) => {
        const url = `https://api.github.com/user/starred/${fullName}`;
        const response = await fetchFromGitHub(url, { headers });

        // Check for rate limit
        if (
          response.status === 403 &&
          response.headers.get("x-ratelimit-remaining") === "0"
        ) {
          const resetHeader = response.headers.get("x-ratelimit-reset");
          if (resetHeader) {
            rateLimitReset = Number(resetHeader);
          }
          throw new Error("rate_limited");
        }

        // 204 = starred, 404 = not starred
        return { fullName, starred: response.status === 204 };
      })
    );

    // Fork check — single call to get user's forks
    const forksUrl = `https://api.github.com/user/repos?type=forks&per_page=100&sort=updated`;
    const forksResponse = await fetchFromGitHub(forksUrl, { headers });

    const forkedSources = new Set<string>();
    if (forksResponse.ok) {
      const forksData = await forksResponse.json();
      for (const fork of forksData) {
        if (fork.source?.full_name) {
          forkedSources.add(fork.source.full_name);
        }
      }
    }

    // Build response
    const statuses: Record<string, { starred: boolean; forked: boolean }> = {};
    for (let i = 0; i < repos.length; i++) {
      const fullName = repos[i];
      const starResult = starResults[i];
      const starred =
        starResult.status === "fulfilled" ? starResult.value.starred : false;
      statuses[fullName] = {
        starred,
        forked: forkedSources.has(fullName),
      };
    }

    const response: { statuses: typeof statuses; rateLimitReset?: number } = {
      statuses,
    };
    if (rateLimitReset !== undefined) {
      response.rateLimitReset = rateLimitReset;
    }

    return NextResponse.json(response);
  } catch (error) {
    console.error("GET /api/github/status error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
