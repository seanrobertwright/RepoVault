import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PATCH = withGitHubSession(async (req, octokit) => {
  const url = new URL(req.url);
  const segments = url.pathname.split("/");
  const threadIdx = segments.indexOf("notifications") + 1;
  const thread_id = parseInt(segments[threadIdx], 10);

  if (isNaN(thread_id)) {
    return NextResponse.json(
      { error: "Invalid thread ID" },
      { status: 400 }
    );
  }

  await octokit.rest.activity.markThreadAsRead({ thread_id });

  return NextResponse.json({ success: true, threadId: thread_id });
});
