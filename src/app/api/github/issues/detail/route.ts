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

    const url = `https://api.github.com/repos/${owner}/${repo}/issues/${number}`;
    const result = await cachedGitHubFetch(url, accessToken, session.user.id);

    return NextResponse.json({
      item: result.data,
      rateLimitRemaining: result.rateLimitRemaining,
      rateLimitReset: result.rateLimitReset,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    }
    console.error("GET /api/github/issues/detail error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
