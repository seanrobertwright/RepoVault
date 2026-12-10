import { loadRepoCommits, viewerPageRoute } from "@/lib/pages/viewer";

// GET /api/pages/viewer/commits?owner&repo[&path]: the props of a repo's commit list
export const GET = viewerPageRoute((octokit, address, params) =>
  loadRepoCommits(octokit, address, params.get("path") ?? ""),
);
