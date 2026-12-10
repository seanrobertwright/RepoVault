import { loadDashboardPage } from "@/lib/pages/dashboard";
import { pageResponse } from "@/lib/pages/page-route";

// GET /api/pages/dashboard: the props of the dashboard page
export async function GET() {
  return pageResponse("/api/pages/dashboard", loadDashboardPage);
}
