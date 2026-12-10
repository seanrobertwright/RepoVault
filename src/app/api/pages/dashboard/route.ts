import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { loadDashboardPage } from "@/lib/pages/dashboard";

// GET /api/pages/dashboard: the props of the dashboard page
export async function GET() {
  try {
    const session = await requireAuth();
    return NextResponse.json(await loadDashboardPage(session.user.id));
  } catch (error) {
    if (error instanceof Response) return error;
    logger.error("route_error", {
      route: "GET /api/pages/dashboard",
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : undefined,
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
