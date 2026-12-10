import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { hasErrorCode } from "@/lib/errors";
import { PUBLIC_REPO } from "@/lib/saved-repos";

// GET /api/compare/[id] — fetch a saved comparison with full repo data
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const comparison = await prisma.comparison.findUnique({
      where: { id, userId: session.user.id },
    });

    if (!comparison) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const repoIds = JSON.parse(comparison.repoIds) as string[];
    // An older comparison can hold another user's repo.
    const [own, others] = await Promise.all([
      prisma.repo.findMany({
        where: { id: { in: repoIds }, userId: session.user.id },
      }),
      prisma.repo.findMany({
        where: { id: { in: repoIds }, userId: { not: session.user.id } },
        select: PUBLIC_REPO,
      }),
    ]);
    const repos = [...own, ...others];

    return NextResponse.json({
      comparison: {
        id: comparison.id,
        title: comparison.title,
        createdAt: comparison.createdAt.toISOString(),
      },
      repos,
    });
  } catch (error) {
    console.error("GET /api/compare/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/compare/[id] — delete a saved comparison
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    await prisma.comparison.delete({ where: { id, userId: session.user.id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (hasErrorCode(error, "P2025")) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    console.error("DELETE /api/compare/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
