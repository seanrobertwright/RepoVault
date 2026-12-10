import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchRepoReadmeImage } from "@/lib/github";
import { errorMessage } from "@/lib/errors";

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
      select: { owner: true, name: true, thumbnailUrl: true },
    });

    if (!repo) {
      return NextResponse.json({ error: "Repository not found" }, { status: 404 });
    }

    // Return cached URL if it exists
    if (repo.thumbnailUrl) {
      return NextResponse.json({ url: repo.thumbnailUrl === "none" ? null : repo.thumbnailUrl });
    }

    // Fetch from GitHub
    const url = await fetchRepoReadmeImage(account.access_token, repo.owner, repo.name);

    // Cache the result (use "none" if no image to avoid re-fetching)
    await prisma.repo.update({
      where: { id },
      data: { thumbnailUrl: url || "none" },
    });

    return NextResponse.json({ url });
  } catch (error) {
    console.error("Error fetching repo thumbnail:", error);
    return NextResponse.json(
      {
        error: "Internal Server Error",
        details: errorMessage(error, String(error)),
        stack: error instanceof Error ? error.stack : undefined,
      },
      { status: 500 }
    );
  }
}
