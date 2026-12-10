import { loadCollectionDetailPage } from "@/lib/pages/collections";
import { pageResponse } from "@/lib/pages/page-route";

// GET /api/pages/collections/[id]: the props of a collection's page
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return pageResponse("/api/pages/collections/[id]", (userId) =>
    loadCollectionDetailPage(userId, id),
  );
}
