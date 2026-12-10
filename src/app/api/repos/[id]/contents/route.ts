import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchGitHub } from "@/lib/github";
import { logger } from "@/lib/logger";
import { parseGithubRepoId } from "@/lib/saved-repos";

// GET /api/repos/[id]/contents?path= — proxy GitHub API to get file/directory contents
export async function GET(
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

    const rawPath = request.nextUrl.searchParams.get("path") || "";
    const segments = rawPath.split("/").filter(Boolean);
    if (segments.some((s) => s === "..")) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }
    const path = segments.map(encodeURIComponent).join("/");
    const ref = request.nextUrl.searchParams.get("ref");
    const url = `https://api.github.com/repos/${owner}/${name}/contents/${path}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`;

    const response = await fetchGitHub(url, accessToken, {
      route: "GET /api/repos/[id]/contents",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();

    // Normalize GitHub's response into the shape FileTreeBrowser expects
    if (Array.isArray(data)) {
      // Directory listing — GitHub returns an array of items
      const items = data
        .map((item: { name: string; path: string; type: string; size: number }) => ({
          name: item.name,
          path: item.path,
          type: item.type === "dir" ? "dir" : "file",
          size: item.size || 0,
        }))
        .sort((a: { type: string; name: string }, b: { type: string; name: string }) => {
          // Directories first, then files, alphabetical within each
          if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
          return a.name.localeCompare(b.name);
        });
      return NextResponse.json({ type: "directory", items });
    }

    // Single file — return as-is
    return NextResponse.json(data);
  } catch (error) {
    logger.error("route_error", {
      route: "GET /api/repos/[id]/contents",
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : undefined,
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
