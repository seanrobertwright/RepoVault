import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SessionWithToken } from "@/lib/auth";

// GET /api/projects/[id] — get single project with all repos
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        projectRepos: {
          where: { repo: { userId: session.user.id } },
          orderBy: { sortOrder: "asc" },
          include: {
            repo: {
              select: {
                id: true,
                fullName: true,
                name: true,
                owner: true,
                description: true,
                language: true,
                stargazersCount: true,
                url: true,
                topics: true,
              },
            },
          },
        },
      },
    });

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (project.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Build projectCounts: for each repo, how many of the user's OTHER projects it belongs to
    const repoIds = project.projectRepos.map((pr) => pr.repoId);
    const projectCounts: Record<string, number> = {};

    if (repoIds.length > 0) {
      const counts = await prisma.projectRepo.groupBy({
        by: ["repoId"],
        where: { repoId: { in: repoIds }, project: { userId: session.user.id } },
        _count: true,
      });

      for (const c of counts) {
        // Subtract 1 because we don't count the current project
        projectCounts[c.repoId] = c._count - 1;
      }
    }

    return NextResponse.json({ ...project, projectCounts });
  } catch (error) {
    console.error("GET /api/projects/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PATCH /api/projects/[id] — update project
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const project = await prisma.project.findUnique({
      where: { id },
      select: { userId: true },
    });

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (project.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const allowedFields = ["name", "description", "isPinned", "isArchived", "sortOrder"];
    const data: Record<string, unknown> = {};

    for (const field of allowedFields) {
      if (field in body) {
        data[field] = field === "name" && typeof body[field] === "string"
          ? body[field].trim()
          : body[field];
      }
    }

    const updated = await prisma.project.update({
      where: { id },
      data,
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("PATCH /api/projects/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/projects/[id] — delete project
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const project = await prisma.project.findUnique({
      where: { id },
      select: { userId: true },
    });

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (project.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.project.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/projects/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
