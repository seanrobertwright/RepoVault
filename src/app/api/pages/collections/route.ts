import { loadCollectionsPage } from "@/lib/pages/collections";
import { pageResponse } from "@/lib/pages/page-route";

// GET /api/pages/collections: the props of the collection list
export async function GET() {
  return pageResponse("/api/pages/collections", loadCollectionsPage);
}
