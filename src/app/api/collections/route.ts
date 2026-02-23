import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/collections — list all collections for the user
export async function GET(_request: NextRequest) {
  // TODO: auth check — get session and extract userId
  // const session = await auth();
  // if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // const userId = session.user.id;

  try {
    const collections = await prisma.collection.findMany({
      // TODO: filter by userId once auth is integrated
      // where: { userId },
      include: {
        _count: {
          select: { repoCollections: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    // Transform to include repoCount
    const result = collections.map((col) => ({
      ...col,
      repoCount: col._count.repoCollections,
    }));

    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/collections error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/collections — create a new collection
export async function POST(request: NextRequest) {
  // TODO: auth check
  try {
    const body = await request.json();
    const { name, description, icon, color, userId } = body;

    if (!name || !userId) {
      return NextResponse.json(
        { error: "name and userId are required" },
        { status: 400 }
      );
    }

    const collection = await prisma.collection.create({
      data: {
        name,
        description: description || null,
        icon: icon || null,
        color: color || "#00ffff",
        userId,
      },
    });

    return NextResponse.json(collection, { status: 201 });
  } catch (error) {
    console.error("POST /api/collections error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
