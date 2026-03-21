import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";
import {
  getNotificationPriority,
  sortByPriority,
} from "@/lib/notification-priority";
import { resolveNotificationUrl } from "@/lib/notification-url-resolver";

export const GET = withGitHubSession(async (req, octokit) => {
  const all = req.nextUrl.searchParams.get("all") === "true";
  const participating =
    req.nextUrl.searchParams.get("participating") === "true";
  const page = parseInt(req.nextUrl.searchParams.get("page") || "1", 10);
  const perPage = parseInt(
    req.nextUrl.searchParams.get("per_page") || "30",
    10
  );

  const { data, headers } = await octokit.rest.activity.listNotificationsForAuthenticatedUser({
    all,
    participating,
    page,
    per_page: perPage,
  });

  const items = data.map((n) => {
    const repoFullName = n.repository.full_name;
    const [owner, name] = repoFullName.split("/");
    const priority = getNotificationPriority(n.reason);
    const resolved = resolveNotificationUrl(
      n.subject.url,
      n.subject.type,
      repoFullName
    );

    return {
      id: n.id,
      reason: n.reason,
      subject: {
        title: n.subject.title,
        type: n.subject.type,
        url: n.subject.url,
      },
      repository: {
        full_name: repoFullName,
        owner,
        name,
      },
      unread: n.unread,
      updated_at: n.updated_at,
      priority,
      internalUrl: resolved.href,
      isInternalLink: resolved.isInternal,
    };
  });

  const sorted = sortByPriority(items);

  return NextResponse.json({
    items: sorted,
    hasMore: data.length === perPage,
    rateLimitRemaining: parseInt(
      (headers as Record<string, string>)["x-ratelimit-remaining"] || "0",
      10
    ),
  });
});
