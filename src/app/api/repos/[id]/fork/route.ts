import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchGitHub } from "@/lib/github";
import { logger } from "@/lib/logger";

// POST /api/repos/[id]/fork — fork a repo via GitHub API
export async function POST(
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

    const url = `https://api.github.com/repos/${repo.owner}/${repo.name}/forks`;

    const response = await fetchGitHub(url, accessToken, {
      method: "POST",
      route: "POST /api/repos/[id]/fork",
    });

    if (!response.ok) {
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
    logger.error("route_error", {
      route: "POST /api/repos/[id]/fork",
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
