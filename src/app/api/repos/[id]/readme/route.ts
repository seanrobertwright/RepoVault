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

    const repo = await prisma.repo.findUnique({
      where: { id, userId: session.user.id },
      select: { owner: true, name: true },
    });

    if (!repo) {
      return NextResponse.json({ error: "Repository not found" }, { status: 404 });
    }

    const response = await fetch(
      `https://api.github.com/repos/${repo.owner}/${repo.name}/readme`,
      {
        headers: {
          Authorization: `Bearer ${account.access_token}`,
          Accept: "application/vnd.github.v3+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      }
    );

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

    if (!data.content || data.encoding !== "base64") {
      return NextResponse.json({ content: null, message: "README not base64 encoded" });
    }

    const content = Buffer.from(data.content, "base64").toString("utf-8");

    return NextResponse.json({
      content,
      name: data.name,
      path: data.path,
      htmlUrl: data.html_url,
    });
  } catch (error: any) {
    console.error("Error fetching README:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
