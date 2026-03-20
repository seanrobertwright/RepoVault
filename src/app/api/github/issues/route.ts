import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  const state =
    (req.nextUrl.searchParams.get("state") as "open" | "closed" | "all") ||
    "open";
  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "25");
  const labels = req.nextUrl.searchParams.get("labels") || undefined;
  const sort =
    (req.nextUrl.searchParams.get("sort") as
      | "created"
      | "updated"
      | "comments") || "updated";
  const direction =
    (req.nextUrl.searchParams.get("direction") as "asc" | "desc") || "desc";

  const { data } = await octokit.rest.issues.listForRepo({
    owner,
    repo,
    state,
    page,
    per_page,
    labels,
    sort,
    direction,
  });

  // GitHub's issues endpoint includes pull requests -- filter them out
  const filtered = data.filter(
    (item) => !("pull_request" in item && item.pull_request)
  );

  return NextResponse.json({
    items: filtered,
    hasMore: filtered.length >= per_page,
  });
});
