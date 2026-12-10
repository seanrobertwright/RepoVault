import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { parseGithubRepoId } from "@/lib/saved-repos";

// GET /api/compare — list saved comparisons for the current user
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.user.id;
    const comparisons = await prisma.comparison.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    // Parse repoIds JSON and fetch repo names for display
    const enriched = await Promise.all(
      comparisons.map(async (c) => {
        const repoIds = JSON.parse(c.repoIds) as string[];
        const repos = await prisma.repo.findMany({
          where: { id: { in: repoIds } },
          select: { id: true, name: true, owner: true, fullName: true },
        });
        return {
          id: c.id,
          title: c.title,
          repoIds,
          repos,
          createdAt: c.createdAt.toISOString(),
        };
      })
    );

    return NextResponse.json({ comparisons: enriched });
  } catch (error) {
    console.error("GET /api/compare error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/compare — save a new comparison
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { repoIds, title } = body as { repoIds: string[]; title?: string };

    if (!repoIds || !Array.isArray(repoIds) || repoIds.length < 2 || repoIds.length > 4) {
      return NextResponse.json(
        { error: "Must provide 2-4 repo IDs" },
        { status: 400 }
      );
    }

    if (!repoIds.every((id) => typeof id === "string")) {
      return NextResponse.json({ error: "Repo IDs must be text" }, { status: 400 });
    }

    // `github:owner/name` stands for a repo nobody saved, as on the trending page.
    const savedIds = [...new Set(repoIds.filter((id) => !parseGithubRepoId(id)))];
    const owned = await prisma.repo.count({
      where: { id: { in: savedIds }, userId: session.user.id },
    });
    if (owned !== savedIds.length) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    const comparison = await prisma.comparison.create({
      data: {
        repoIds: JSON.stringify(repoIds),
        title: title || undefined,
        userId: session.user.id,
      },
    });

    return NextResponse.json({ comparison }, { status: 201 });
  } catch (error) {
    console.error("POST /api/compare error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
