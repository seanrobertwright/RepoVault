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
    const ref = request.nextUrl.searchParams.get("ref");
    if (!owner || !repo || !ref) {
      return NextResponse.json(
        { error: "owner, repo, and ref parameters required" },
        { status: 400 }
      );
    }

    const url = `https://api.github.com/repos/${owner}/${repo}/commits/${ref}/check-runs`;
    const result = await cachedGitHubFetch(url, session.accessToken);

    return NextResponse.json(result.data);
  } catch (error: unknown) {
    console.error("GET /api/github/checks error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
