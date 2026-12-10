import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { cachedGitHubFetch } from "@/lib/github-cache";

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

    const owner = request.nextUrl.searchParams.get("owner");
    const repo = request.nextUrl.searchParams.get("repo");
    const number = request.nextUrl.searchParams.get("number");
    if (!owner || !repo || !number) {
      return NextResponse.json(
        { error: "owner, repo, and number parameters required" },
        { status: 400 }
      );
    }

    const page = request.nextUrl.searchParams.get("page") || "1";
    const url = `https://api.github.com/repos/${owner}/${repo}/issues/${number}/comments?per_page=30&page=${page}`;
    const result = await cachedGitHubFetch(url, accessToken, session.user.id);

    return NextResponse.json({
      items: result.data,
      hasMore: result.hasMore,
      rateLimitRemaining: result.rateLimitRemaining,
      rateLimitReset: result.rateLimitReset,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return NextResponse.json({ error: "Not found", items: [] }, { status: 404 });
    }
    console.error("GET /api/github/issues/comments error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const accessToken = await getGitHubAccessToken(session.user.id);
    if (!accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { owner, repo, number, body } = await request.json();
    if (!owner || !repo || !number || !body) {
      return NextResponse.json(
        { error: "owner, repo, number, and body are required" },
        { status: 400 }
      );
    }

    const url = `https://api.github.com/repos/${owner}/${repo}/issues/${number}/comments`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ body }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      return NextResponse.json(
        { error: data.message || `Error ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json({ item: data });
  } catch (error) {
    console.error("POST /api/github/issues/comments error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
