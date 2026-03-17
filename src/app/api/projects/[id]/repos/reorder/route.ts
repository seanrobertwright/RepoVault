import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SessionWithToken } from "@/lib/auth";

// PATCH /api/projects/[id]/repos/reorder — bulk reorder repos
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
    const { repoIds } = body;

    if (!Array.isArray(repoIds) || repoIds.length === 0) {
      return NextResponse.json(
        { error: "repoIds must be a non-empty array" },
        { status: 400 }
      );
    }

    // Update all sort orders in a transaction
    await prisma.$transaction(
      repoIds.map((repoId: string, index: number) =>
        prisma.projectRepo.update({
          where: {
            projectId_repoId: {
              projectId: id,
              repoId,
            },
          },
          data: { sortOrder: index },
        })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH /api/projects/[id]/repos/reorder error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
