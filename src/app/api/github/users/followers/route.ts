import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const maxDuration = 60;

// GET /api/github/users/followers — list users who follow me, with follow-back status
export const GET = withGitHubSession(async (_req, octokit) => {
  // Fetch followers and following in parallel
  const [followers, following] = await Promise.all([
    fetchAllPages(octokit, "GET /user/followers"),
    fetchAllPages(octokit, "GET /user/following"),
  ]);

  const followingSet = new Set(following.map((u) => u.login));

  const result = followers.map((u) => ({
    login: u.login,
    avatar_url: u.avatar_url,
    followingBack: followingSet.has(u.login),
  }));

  return NextResponse.json({ followers: result });
});

async function fetchAllPages(
  octokit: Parameters<Parameters<typeof withGitHubSession>[0]>[1],
  route: "GET /user/followers" | "GET /user/following"
) {
  const users: Array<{ login: string; avatar_url: string }> = [];
  for await (const response of octokit.paginate.iterator(route, {
    per_page: 100,
  })) {
    for (const user of response.data as Array<{
      login: string;
      avatar_url: string;
    }>) {
      users.push({ login: user.login, avatar_url: user.avatar_url });
    }
  }
  return users;
}
