import { loadRepoBranches, viewerPageRoute } from "@/lib/pages/viewer";

// GET /api/pages/viewer/branches?owner&repo: the props of a repo's branch list
export const GET = viewerPageRoute(loadRepoBranches);
