import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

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
      where: { id },
    });

    if (!comparison || comparison.userId !== session.user.id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const repoIds = JSON.parse(comparison.repoIds) as string[];
    const repos = await prisma.repo.findMany({
      where: { id: { in: repoIds }, userId: session.user.id },
    });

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

    const comparison = await prisma.comparison.findUnique({
      where: { id },
    });

    if (!comparison || comparison.userId !== session.user.id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await prisma.comparison.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/compare/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
