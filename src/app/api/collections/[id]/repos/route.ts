import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth, type SessionWithToken } from "@/lib/auth";
import { hasErrorCode } from "@/lib/errors";

// POST /api/collections/[id]/repos — add a repo to a collection
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { id: collectionId } = await params;
    const body = await request.json();
    const { repoId } = body;

    if (!repoId) {
      return NextResponse.json(
        { error: "repoId is required" },
        { status: 400 }
      );
    }

    // Check that both exist and belong to the user
    const [collection, repo] = await Promise.all([
      prisma.collection.findUnique({ where: { id: collectionId, userId: session.user.id } }),
      prisma.repo.findUnique({ where: { id: repoId, userId: session.user.id } }),
    ]);

    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    const repoCollection = await prisma.repoCollection.upsert({
      where: {
        repoId_collectionId: { repoId, collectionId },
      },
      update: {},
      create: { repoId, collectionId },
      include: { repo: true, collection: true },
    });

    return NextResponse.json(repoCollection, { status: 201 });
  } catch (error) {
    console.error("POST /api/collections/[id]/repos error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/collections/[id]/repos — remove a repo from a collection
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { id: collectionId } = await params;
    const { searchParams } = new URL(request.url);
    const repoId = searchParams.get("repoId");

    if (!repoId) {
      return NextResponse.json(
        { error: "repoId query param is required" },
        { status: 400 }
      );
    }

    const collection = await prisma.collection.findUnique({
      where: { id: collectionId, userId: session.user.id },
      select: { id: true },
    });

    if (!collection) {
      return NextResponse.json(
        { error: "Collection not found" },
        { status: 404 }
      );
    }

    // The repo itself may be another user's: the collection is what must be ours.
    await prisma.repoCollection.delete({
      where: {
        repoId_collectionId: { repoId, collectionId },
        collection: { userId: session.user.id },
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (hasErrorCode(error, "P2025")) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }
    console.error("DELETE /api/collections/[id]/repos error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
