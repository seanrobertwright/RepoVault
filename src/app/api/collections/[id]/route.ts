import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth, type SessionWithToken } from "@/lib/auth";

// GET /api/collections/[id] — get single collection with repos
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { id } = await params;
    const userId = session.user.id;

    const collection = await prisma.collection.findUnique({
      where: { id, userId },
      include: {
        repoCollections: {
          where: { repo: { userId } },
          include: {
            repo: {
              include: {
                repoTags: { where: { tag: { userId } }, include: { tag: true } },
              },
            },
          },
        },
        _count: {
          select: { repoCollections: { where: { repo: { userId } } } },
        },
      },
    });

    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ...collection,
      repoCount: collection._count.repoCollections,
      repos: collection.repoCollections.map((rc) => rc.repo),
    });
  } catch (error) {
    console.error("GET /api/collections/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PATCH /api/collections/[id] — update a collection
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { id } = await params;
    const body = await request.json();

    const allowedFields: Record<string, unknown> = {};
    if (body.name !== undefined) allowedFields.name = body.name;
    if (body.description !== undefined)
      allowedFields.description = body.description;
    if (body.icon !== undefined) allowedFields.icon = body.icon;
    if (body.color !== undefined) allowedFields.color = body.color;
    if (body.sortOrder !== undefined) allowedFields.sortOrder = body.sortOrder;

    if (Object.keys(allowedFields).length === 0) {
      return NextResponse.json(
        { error: "No valid fields to update" },
        { status: 400 }
      );
    }

    const collection = await prisma.collection.update({
      where: { id },
      data: allowedFields,
    });

    return NextResponse.json(collection);
  } catch (error) {
    console.error("PATCH /api/collections/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/collections/[id] — delete a collection
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { id } = await params;

    await prisma.collection.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/collections/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
