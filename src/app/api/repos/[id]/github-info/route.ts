import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchGitHub } from "@/lib/github";
import { logger } from "@/lib/logger";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const account = await prisma.account.findFirst({
      where: { userId: session.user.id, provider: "github" },
    });

    if (!account?.access_token) {
      return NextResponse.json({ error: "GitHub account not connected" }, { status: 403 });
    }

    const { id } = await params;

    // Support synthetic IDs from trending repos (e.g., "github:owner/name")
    let owner: string;
    let name: string;
    if (id.startsWith("github:")) {
      const fullName = id.slice("github:".length);
      const parts = fullName.split("/");
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        return NextResponse.json({ error: "Invalid repository identifier" }, { status: 400 });
      }
      [owner, name] = parts;
    } else {
      const repo = await prisma.repo.findUnique({
        where: { id, userId: session.user.id },
        select: { owner: true, name: true },
      });
      if (!repo) {
        return NextResponse.json({ error: "Repository not found" }, { status: 404 });
      }
      owner = repo.owner;
      name = repo.name;
    }

    const response = await fetchGitHub(
      `https://api.github.com/repos/${owner}/${name}`,
      account.access_token,
      { route: "GET /api/repos/[id]/github-info" }
    );

    if (!response.ok) {
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();

    return NextResponse.json({
      fullName: data.full_name,
      description: data.description,
      homepage: data.homepage,
      language: data.language,
      stargazersCount: data.stargazers_count,
      forksCount: data.forks_count,
      watchersCount: data.watchers_count,
      openIssuesCount: data.open_issues_count,
      defaultBranch: data.default_branch,
      license: data.license
        ? { name: data.license.name, spdxId: data.license.spdx_id }
        : null,
      topics: data.topics || [],
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      pushedAt: data.pushed_at,
      size: data.size,
      isArchived: data.archived,
      isFork: data.fork,
      parentFullName: data.parent?.full_name || null,
      isTemplate: data.is_template,
      hasWiki: data.has_wiki,
      hasPages: data.has_pages,
      htmlUrl: data.html_url,
      cloneUrl: data.clone_url,
      sshUrl: data.ssh_url,
      networkCount: data.network_count,
      subscribersCount: data.subscribers_count,
      owner: {
        login: data.owner.login,
        avatarUrl: data.owner.avatar_url,
        htmlUrl: data.owner.html_url,
      },
      permissions: data.permissions
        ? {
            admin: data.permissions.admin,
            push: data.permissions.push,
            pull: data.permissions.pull,
          }
        : undefined,
    });
  } catch (error) {
    logger.error("route_error", {
      route: "GET /api/repos/[id]/github-info",
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : undefined,
    });
    return NextResponse.json(
      { error: "Internal Server Error", details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
