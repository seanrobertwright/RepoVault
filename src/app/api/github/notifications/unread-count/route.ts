import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const { data } = await octokit.rest.activity.listNotificationsForAuthenticatedUser({
    all: false,
    per_page: 100,
  });

  return NextResponse.json({ count: data.length });
});
