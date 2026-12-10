import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { logger } from "@/lib/logger";

// GET /api/collections — list all collections for the user
export async function GET(_request: NextRequest) {
  try {
    const session = await requireAuth();

    const collections = await prisma.collection.findMany({
      where: { userId: session.user.id },
      include: {
        _count: {
          select: { repoCollections: { where: { repo: { userId: session.user.id } } } },
        },
      },
      orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }],
    });

    // Transform to include repoCount
    const result = collections.map((col) => ({
      ...col,
      repoCount: col._count.repoCollections,
    }));

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Response) return error;
    logger.error("route_error", {
      route: "GET /api/collections",
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/collections — create a new collection
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();

    const body = await request.json();
    const { name, description, icon, color } = body;

    if (!name) {
      return NextResponse.json(
        { error: "name is required" },
        { status: 400 }
      );
    }

    const existingCol = await prisma.collection.findFirst({
      where: {
        userId: session.user.id,
        name: { equals: name.trim() }
      }
    });

    if (existingCol) {
      return NextResponse.json({ error: "Collection already exists" }, { status: 400 });
    }

    const collection = await prisma.collection.create({
      data: {
        name: name.trim(),
        description: description || null,
        icon: icon || null,
        color: color || "#00ffff",
        userId: session.user.id,
      },
    });

    return NextResponse.json(collection, { status: 201 });
  } catch (error) {
    if (error instanceof Response) return error;
    logger.error("route_error", {
      route: "POST /api/collections",
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/collections — delete a collection by id
export async function DELETE(request: NextRequest) {
  try {
    const session = await requireAuth();

    const { searchParams } = new URL(request.url);
    const colId = searchParams.get("id");

    if (!colId) {
      return NextResponse.json(
        { error: "id query param is required" },
        { status: 400 }
      );
    }

    const col = await prisma.collection.findUnique({
      where: { id: colId },
      select: { userId: true }
    });

    if (!col) {
      return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    }

    if (col.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.collection.delete({
      where: { id: colId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Response) return error;
    logger.error("route_error", {
      route: "DELETE /api/collections",
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
