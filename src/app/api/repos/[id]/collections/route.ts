import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SessionWithToken } from "@/lib/auth";
import { hasErrorCode } from "@/lib/errors";

// GET /api/repos/[id]/collections — list collections for a repo
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = (await auth()) as SessionWithToken;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: repoId } = await params;

    // Another user can have this repo in their collections too.
    const repo = await prisma.repo.findUnique({
      where: { id: repoId, userId: session.user.id },
      select: {
        repoCollections: {
          where: { collection: { userId: session.user.id } },
          select: { collection: { select: { id: true, name: true, color: true } } },
        },
      },
    });

    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    return NextResponse.json(repo.repoCollections.map((l) => l.collection));
  } catch (error) {
    console.error("GET /api/repos/[id]/collections error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/repos/[id]/collections — add a collection to a repo
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = (await auth()) as SessionWithToken;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: repoId } = await params;
    const body = await request.json();
    const { collectionId } = body;

    if (!collectionId) {
      return NextResponse.json(
        { error: "collectionId is required" },
        { status: 400 }
      );
    }

    // Verify repo exists and belongs to user
    const repo = await prisma.repo.findUnique({
      where: { id: repoId },
      select: { userId: true },
    });

    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    if (repo.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Verify col exists and belongs to user
    const col = await prisma.collection.findUnique({
        where: { id: collectionId },
        select: { userId: true },
      });
  
      if (!col) {
        return NextResponse.json({ error: "Collection not found" }, { status: 404 });
      }
  
      if (col.userId !== session.user.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

    // Link tag to repo
    const _repoCol = await prisma.repoCollection.create({
      data: {
        repoId,
        collectionId,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    // Ignore unique constraint violations (already tagged)
    if (hasErrorCode(error, "P2002")) {
        return NextResponse.json({ success: true });
    }

    console.error("Error adding collection to repo:", error);
    return NextResponse.json(
      { error: "Failed to add collection to repo" },
      { status: 500 }
    );
  }
}

// DELETE /api/repos/[id]/collections — unlink a collection from a repo
export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
  ) {
    try {
      const session = (await auth()) as SessionWithToken;
      if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
  
      const { id: repoId } = await params;
      const { searchParams } = new URL(request.url);
      const collectionId = searchParams.get("collectionId");
  
      if (!collectionId) {
        return NextResponse.json(
          { error: "collectionId query parameter is required" },
          { status: 400 }
        );
      }
  
      // Verify repo exists and belongs to user
      const repo = await prisma.repo.findUnique({
        where: { id: repoId },
        select: { userId: true },
      });
  
      if (!repo) {
        return NextResponse.json({ error: "Repo not found" }, { status: 404 });
      }
  
      if (repo.userId !== session.user.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
  
      // Another user can have this repo in their collections too, and theirs stays.
      await prisma.repoCollection.delete({
        where: {
            repoId_collectionId: {
                repoId,
                collectionId
            },
            collection: { userId: session.user.id },
        },
      });
  
      return NextResponse.json({ success: true });
    } catch (error) {
      if (hasErrorCode(error, "P2025")) {
          // Record to delete does not exist
          return NextResponse.json({ success: true });
      }

      console.error("Error removing collection from repo:", error);
      return NextResponse.json(
        { error: "Failed to remove collection from repo" },
        { status: 500 }
      );
    }
  }
