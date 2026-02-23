import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/repos/[id] — get single repo with related data
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // TODO: auth check
  try {
    const { id } = await params;

    const repo = await prisma.repo.findUnique({
      where: { id },
      include: {
        repoTags: { include: { tag: true } },
        repoCollections: { include: { collection: true } },
      },
    });

    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    return NextResponse.json(repo);
  } catch (error) {
    console.error("GET /api/repos/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PATCH /api/repos/[id] — update repo notes (and potentially other fields)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // TODO: auth check
  try {
    const { id } = await params;
    const body = await request.json();

    // Only allow updating certain fields
    const allowedFields: Record<string, unknown> = {};
    if (body.notes !== undefined) allowedFields.notes = body.notes;

    if (Object.keys(allowedFields).length === 0) {
      return NextResponse.json(
        { error: "No valid fields to update" },
        { status: 400 }
      );
    }

    const repo = await prisma.repo.update({
      where: { id },
      data: allowedFields,
    });

    return NextResponse.json(repo);
  } catch (error) {
    console.error("PATCH /api/repos/[id] error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
