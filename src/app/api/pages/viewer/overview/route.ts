import { loadRepoOverview, viewerPageRoute } from "@/lib/pages/viewer";

// GET /api/pages/viewer/overview?owner&repo: the props of a repo's home page
export const GET = viewerPageRoute(loadRepoOverview);
