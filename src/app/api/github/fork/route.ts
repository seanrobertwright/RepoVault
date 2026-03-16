import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

function handleRateLimit(response: Response) {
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
  return null;
}

// POST /api/github/fork — fork a repo by fullName
export async function POST(request: NextRequest) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { fullName } = await request.json();
    if (!fullName || typeof fullName !== "string") {
      return NextResponse.json(
        { error: "fullName is required" },
        { status: 400 }
      );
    }

    const url = `https://api.github.com/repos/${fullName}/forks`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    // Rate limit check
    const rateLimitResponse = handleRateLimit(response);
    if (rateLimitResponse) return rateLimitResponse;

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
