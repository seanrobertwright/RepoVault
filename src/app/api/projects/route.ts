import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SessionWithToken } from "@/lib/auth";

// GET /api/projects — list all projects for the user
export async function GET(request: NextRequest) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userId = session.user.id;
    const { searchParams } = new URL(request.url);
    const includeArchived = searchParams.get("includeArchived") === "true";

    const where: Record<string, unknown> = { userId };
    if (!includeArchived) {
      where.isArchived = false;
    }

    const projects = await prisma.project.findMany({
      where,
      include: {
        _count: {
          select: { projectRepos: { where: { repo: { userId } } } },
        },
        projectRepos: {
          where: { repo: { userId } },
          take: 3,
          orderBy: { sortOrder: "asc" },
          include: {
            repo: {
              select: {
                name: true,
                language: true,
                fullName: true,
              },
            },
          },
        },
      },
      orderBy: [
        { isPinned: "desc" },
        { sortOrder: "asc" },
        { updatedAt: "desc" },
      ],
    });

    const result = projects.map((p) => ({
      ...p,
      repoCount: p._count.projectRepos,
      previewRepos: p.projectRepos.map((pr) => pr.repo),
    }));

    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/projects error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/projects — create a new project
export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { name, description } = body;

    if (!name || !name.trim()) {
      return NextResponse.json(
        { error: "name is required" },
        { status: 400 }
      );
    }

    const existing = await prisma.project.findFirst({
      where: {
        userId: session.user.id,
        name: { equals: name.trim() },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: "Project with this name already exists" },
        { status: 400 }
      );
    }

    const project = await prisma.project.create({
      data: {
        name: name.trim(),
        description: description || null,
        userId: session.user.id,
      },
    });

    return NextResponse.json(project, { status: 201 });
  } catch (error) {
    console.error("POST /api/projects error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
