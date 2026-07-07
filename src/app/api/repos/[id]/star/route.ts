import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchGitHub } from "@/lib/github";
import { logger } from "@/lib/logger";

// GET /api/repos/[id]/star — check if repo is starred
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const accessToken = await getGitHubAccessToken(session.user.id);
    if (!accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const repo = await prisma.repo.findUnique({ where: { id }, select: { owner: true, name: true } });
    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    const url = `https://api.github.com/user/starred/${repo.owner}/${repo.name}`;

    const response = await fetchGitHub(url, accessToken, {
      route: "GET /api/repos/[id]/star",
    });

    // 204 = starred, 404 = not starred
    return NextResponse.json({ starred: response.status === 204 });
  } catch (error) {
    logger.error("route_error", {
      route: "GET /api/repos/[id]/star",
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/repos/[id]/star — star or unstar a repo
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const accessToken = await getGitHubAccessToken(session.user.id);
    if (!accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const repo = await prisma.repo.findUnique({ where: { id }, select: { owner: true, name: true } });
    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    const body = await request.json();
    const { starred } = body; // true = star, false = unstar

    const url = `https://api.github.com/user/starred/${repo.owner}/${repo.name}`;

    const response = await fetchGitHub(url, accessToken, {
      method: starred ? "PUT" : "DELETE",
      headers: { "Content-Length": "0" },
      route: "POST /api/repos/[id]/star",
    });

    if (!response.ok && response.status !== 204) {
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    return NextResponse.json({ starred });
  } catch (error) {
    logger.error("route_error", {
      route: "POST /api/repos/[id]/star",
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
