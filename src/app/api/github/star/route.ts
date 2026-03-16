import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

const GITHUB_HEADERS = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github.v3+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "Content-Length": "0",
});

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

// PUT /api/github/star — star a repo by fullName
export async function PUT(request: NextRequest) {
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

    const url = `https://api.github.com/user/starred/${fullName}`;
    const response = await fetch(url, {
      method: "PUT",
      headers: GITHUB_HEADERS(session.accessToken),
    });

    const rateLimitResponse = handleRateLimit(response);
    if (rateLimitResponse) return rateLimitResponse;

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

    const url = `https://api.github.com/user/starred/${fullName}`;
    const response = await fetch(url, {
      method: "DELETE",
      headers: GITHUB_HEADERS(session.accessToken),
    });

    const rateLimitResponse = handleRateLimit(response);
    if (rateLimitResponse) return rateLimitResponse;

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
