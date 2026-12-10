import { loadComparePage } from "@/lib/pages/compare";
import { pageResponse } from "@/lib/pages/page-route";

// GET /api/pages/compare: the props of the compare page that come from the database
export async function GET() {
  return pageResponse("/api/pages/compare", loadComparePage);
}
