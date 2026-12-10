import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { parseFindingIndex, parseFindingReview, readJson, reviewFinding, reviewErrorResponse } from "@/lib/security/review";

// PATCH /api/security/reports/[id]/findings/[index] — set a finding's status and note
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; index: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id, index } = await params;
    const findingIndex = parseFindingIndex(index);
    const review = parseFindingReview(await readJson(request));
    return NextResponse.json(await reviewFinding({ id, userId: session.user.id }, findingIndex, review));
  } catch (error) {
    return reviewErrorResponse(error, "PATCH /api/security/reports/[id]/findings/[index]");
  }
}
