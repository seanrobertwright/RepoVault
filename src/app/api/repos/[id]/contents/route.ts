import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
    const path = request.nextUrl.searchParams.get("path") || "";

    const repo = await prisma.repo.findUnique({
      where: { id, userId: session.user.id },
      select: { owner: true, name: true },
    });

    if (!repo) {
      return NextResponse.json({ error: "Repository not found" }, { status: 404 });
    }

    const apiUrl = path
      ? `https://api.github.com/repos/${repo.owner}/${repo.name}/contents/${encodeURIComponent(path)}`
      : `https://api.github.com/repos/${repo.owner}/${repo.name}/contents`;

    const response = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${account.access_token}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `GitHub API error: ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();

    // If it's a directory, data is an array
    if (Array.isArray(data)) {
      const items = data.map((item: any) => ({
        name: item.name,
        path: item.path,
        type: item.type, // "file" or "dir"
        size: item.size,
        sha: item.sha,
      }));

      // Sort: directories first, then files, alphabetically within each group
      items.sort((a: any, b: any) => {
        if (a.type === b.type) return a.name.localeCompare(b.name);
        return a.type === "dir" ? -1 : 1;
      });

      return NextResponse.json({ items, type: "directory" });
    }

    // Single file
    return NextResponse.json({
      type: "file",
      name: data.name,
      path: data.path,
      size: data.size,
      content: data.content ? Buffer.from(data.content, "base64").toString("utf-8") : null,
      encoding: data.encoding,
    });
  } catch (error: any) {
    console.error("Error fetching contents:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
