import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { checkRateLimit } from "@/lib/github";

const GITHUB_HEADERS = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github.v3+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "Content-Length": "0",
});

// GET /api/github/star?fullName=owner/repo — check if user has starred a repo
export async function GET(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const accessToken = await getGitHubAccessToken(session.user.id);
    if (!accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const fullName = request.nextUrl.searchParams.get("fullName");
    if (!fullName) {
      return NextResponse.json({ error: "fullName is required" }, { status: 400 });
    }

    const url = `https://api.github.com/user/starred/${fullName}`;
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    // 204 = starred, 404 = not starred
    return NextResponse.json({ starred: response.status === 204 });
  } catch (error) {
    console.error("GET /api/github/star error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/github/star — star a repo by fullName
export async function PUT(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const accessToken = await getGitHubAccessToken(session.user.id);
    if (!accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { fullName } = await request.json();
    if (!fullName || typeof fullName !== "string") {
      return NextResponse.json(
        { error: "fullName is required" },
        { status: 400 }
      );
    }

    const url = `https://api.github.com/user/starred/${fullName}`;
    const response = await fetch(url, {
      method: "PUT",
      headers: GITHUB_HEADERS(accessToken),
    });

    const rateLimit = checkRateLimit(response);
    if (rateLimit) return NextResponse.json({ error: "Rate limit exceeded", ...rateLimit }, { status: 429 });

    if (response.status !== 204) {
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    return NextResponse.json({ starred: true });
  } catch (error) {
    console.error("PUT /api/github/star error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/github/star — unstar a repo by fullName
export async function DELETE(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const accessToken = await getGitHubAccessToken(session.user.id);
    if (!accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { fullName } = await request.json();
    if (!fullName || typeof fullName !== "string") {
      return NextResponse.json(
        { error: "fullName is required" },
        { status: 400 }
      );
    }

    const url = `https://api.github.com/user/starred/${fullName}`;
    const response = await fetch(url, {
      method: "DELETE",
      headers: GITHUB_HEADERS(accessToken),
    });

    const rateLimit = checkRateLimit(response);
    if (rateLimit) return NextResponse.json({ error: "Rate limit exceeded", ...rateLimit }, { status: 429 });

    if (response.status !== 204) {
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    return NextResponse.json({ starred: false });
  } catch (error) {
    console.error("DELETE /api/github/star error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
