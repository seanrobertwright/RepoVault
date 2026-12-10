import { loadNewPullRequestPage } from "@/lib/pages/new-pull-request";
import { viewerPageRoute } from "@/lib/pages/viewer";

// GET /api/pages/viewer/new-pull-request?owner&repo: the props of the new-pull-request page
export const GET = viewerPageRoute(loadNewPullRequestPage);
