import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, githubReauthRequired, type SessionWithToken } from "@/lib/auth";
import { checkRateLimit } from "@/lib/github";
import { fetchFromGitHub } from "@/lib/github-client";

// POST /api/github/fork — fork a repo by fullName
export async function POST(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const accessToken = await getGitHubAccessToken(session.user.id);
    if (!accessToken) {
      return githubReauthRequired();
    }

    const { fullName } = await request.json();
    if (!fullName || typeof fullName !== "string") {
      return NextResponse.json(
        { error: "fullName is required" },
        { status: 400 }
      );
    }

    const url = `https://api.github.com/repos/${fullName}/forks`;
    const response = await fetchFromGitHub(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    const rateLimit = checkRateLimit(response);
    if (rateLimit) return NextResponse.json({ error: "Rate limit exceeded", ...rateLimit }, { status: 429 });

    // 403 without rate limit = insufficient permissions
    if (response.status === 403) {
      return NextResponse.json(
        { error: "Insufficient permissions. Please re-authorize.", reauth: true },
        { status: 403 }
      );
    }

    // 200, 201, 202 are all success
    if (
      response.status !== 200 &&
      response.status !== 201 &&
      response.status !== 202
    ) {
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json({
      fullName: data.full_name,
      htmlUrl: data.html_url,
    });
  } catch (error) {
    console.error("POST /api/github/fork error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
