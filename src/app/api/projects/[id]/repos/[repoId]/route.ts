import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SessionWithToken } from "@/lib/auth";

const VALID_STATUSES = ["using", "evaluating", "planned", "deprecated"];

// PATCH /api/projects/[id]/repos/[repoId] — update repo status/notes in project
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; repoId: string }> }
) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id, repoId } = await params;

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
    const data: Record<string, unknown> = {};

    if ("status" in body) {
      if (!VALID_STATUSES.includes(body.status)) {
        return NextResponse.json(
          { error: `status must be one of: ${VALID_STATUSES.join(", ")}` },
          { status: 400 }
        );
      }
      data.status = body.status;
    }

    if ("notes" in body) {
      data.notes = body.notes;
    }

    const updated = await prisma.projectRepo.update({
      where: {
        projectId_repoId: {
          projectId: id,
          repoId,
        },
      },
      data,
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("PATCH /api/projects/[id]/repos/[repoId] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
