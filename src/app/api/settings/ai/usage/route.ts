import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { getUsageStats } from "@/lib/ai/usage-tracker";

export async function GET(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startDate = request.nextUrl.searchParams.get("startDate");
  const endDate = request.nextUrl.searchParams.get("endDate");

  const stats = await getUsageStats({
    startDate: startDate ? new Date(startDate) : undefined,
    endDate: endDate ? new Date(endDate) : undefined,
  });

  return NextResponse.json(stats);
}
