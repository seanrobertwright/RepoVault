import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchGitHub } from "@/lib/github";
import { logger } from "@/lib/logger";
import { parseGithubRepoId } from "@/lib/saved-repos";

// GET /api/repos/[id]/readme — proxy GitHub API to get README content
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
    let owner: string;
    let name: string;
    if (id.startsWith("github:")) {
      const repo = parseGithubRepoId(id);
      if (!repo) {
        return NextResponse.json({ error: "Invalid repository identifier" }, { status: 400 });
      }
      ({ owner, name } = repo);
    } else {
      const repo = await prisma.repo.findUnique({
        where: { id, userId: session.user.id },
        select: { owner: true, name: true },
      });
      if (!repo) {
        return NextResponse.json({ error: "Repo not found" }, { status: 404 });
      }
      owner = repo.owner;
      name = repo.name;
    }

    const url = `https://api.github.com/repos/${owner}/${name}/readme`;

    const response = await fetchGitHub(url, accessToken, {
      route: "GET /api/repos/[id]/readme",
    });

    if (!response.ok) {
      if (response.status === 404) {
        return NextResponse.json({ content: null, message: "No README found" });
      }
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();

    // Decode base64 content
    let content = "";
    if (data.content && data.encoding === "base64") {
      content = Buffer.from(data.content, "base64").toString("utf-8");
    }

    return NextResponse.json({
      content,
      name: data.name,
      path: data.path,
      htmlUrl: data.html_url,
    });
  } catch (error) {
    logger.error("route_error", {
      route: "GET /api/repos/[id]/readme",
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : undefined,
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
