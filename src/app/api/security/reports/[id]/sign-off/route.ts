import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { parseSignOff, readJson, reviewErrorResponse, signOffReport } from "@/lib/security/review";

// POST /api/security/reports/[id]/sign-off — sign off the whole report, with optional notes
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const signOff = parseSignOff(await readJson(request));
    return NextResponse.json(await signOffReport({ id, userId: session.user.id }, signOff));
  } catch (error) {
    return reviewErrorResponse(error, "POST /api/security/reports/[id]/sign-off");
  }
}
