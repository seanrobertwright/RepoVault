import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SessionWithToken } from "@/lib/auth";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = (await auth()) as SessionWithToken;
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { notes } = body;

    if (typeof notes !== "string") {
      return NextResponse.json(
        { error: "Invalid notes format" },
        { status: 400 }
      );
    }

    // Ensure the repo belongs to the user
    const existingRepo = await prisma.repo.findUnique({
      where: { id },
      select: { userId: true },
    });

    if (!existingRepo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    if (existingRepo.userId !== session.user.id) {
      return NextResponse.json({ error: "Foribdden" }, { status: 403 });
    }

    const updatedRepo = await prisma.repo.update({
      where: { id },
      data: { notes },
    });

    return NextResponse.json({ success: true, repo: updatedRepo });
  } catch (error: any) {
    console.error("Error updating notes:", error);
    return NextResponse.json(
      { error: "Failed to update notes" },
      { status: 500 }
    );
  }
}
