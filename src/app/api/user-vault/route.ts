import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth, getGitHubAccessToken, githubReauthRequired, type SessionWithToken } from "@/lib/auth";
import { fetchFromGitHub } from "@/lib/github-client";

const GITHUB_API = "https://api.github.com";

function githubHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

// GET /api/user-vault — list followed users for current user
export async function GET() {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const users = await prisma.followedUser.findMany({
      where: { userId: session.user.id },
      orderBy: { followedAt: "desc" },
    });

    return NextResponse.json({ users });
  } catch (error) {
    console.error("GET /api/user-vault error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/user-vault — follow a user (vault + GitHub)
export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const accessToken = await getGitHubAccessToken(session.user.id);
  if (!accessToken) {
    return githubReauthRequired();
  }

  try {
    const { login } = await request.json();
    if (!login || typeof login !== "string") {
      return NextResponse.json(
        { error: "login is required" },
        { status: 400 }
      );
    }

    // Follow on GitHub via direct API call
    try {
      const res = await fetchFromGitHub(
        `${GITHUB_API}/user/following/${encodeURIComponent(login)}`,
        { method: "PUT", headers: githubHeaders(accessToken) }
      );
      if (!res.ok) {
        console.error(
          `GitHub follow ${login} failed: ${res.status} ${res.statusText}`
        );
      }
    } catch (err) {
      console.error(`Failed to follow ${login} on GitHub:`, err);
    }

    // Save locally
    const followed = await prisma.followedUser.upsert({
      where: {
        userId_login: {
          userId: session.user.id,
          login,
        },
      },
      update: {},
      create: {
        userId: session.user.id,
        login,
      },
    });

    return NextResponse.json(followed, { status: 201 });
  } catch (error) {
    console.error("POST /api/user-vault error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/user-vault — unfollow a user (vault + GitHub)
export async function DELETE(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const accessToken = await getGitHubAccessToken(session.user.id);
  if (!accessToken) {
    return githubReauthRequired();
  }

  try {
    const login = request.nextUrl.searchParams.get("login");
    if (!login) {
      return NextResponse.json(
        { error: "login query parameter is required" },
        { status: 400 }
      );
    }

    // Unfollow on GitHub via direct API call
    try {
      const res = await fetchFromGitHub(
        `${GITHUB_API}/user/following/${encodeURIComponent(login)}`,
        { method: "DELETE", headers: githubHeaders(accessToken) }
      );
      if (!res.ok) {
        console.error(
          `GitHub unfollow ${login} failed: ${res.status} ${res.statusText}`
        );
      }
    } catch (err) {
      console.error(`Failed to unfollow ${login} on GitHub:`, err);
    }

    // Remove locally
    await prisma.followedUser.deleteMany({
      where: {
        userId: session.user.id,
        login,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/user-vault error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
