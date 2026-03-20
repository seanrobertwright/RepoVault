import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { createGitHubClient, type Octokit } from "@/lib/github-client";

type GitHubRouteHandler = (
  req: NextRequest,
  octokit: Octokit,
  session: SessionWithToken
) => Promise<NextResponse>;

export function withGitHubSession(handler: GitHubRouteHandler) {
  return async (req: NextRequest, context?: unknown) => {
    try {
      const session = (await auth()) as SessionWithToken | null;
      if (!session?.accessToken) {
        return NextResponse.json(
          { error: "Unauthorized" },
          { status: 401 }
        );
      }
      const octokit = createGitHubClient(session.accessToken);
      return await handler(req, octokit, session);
    } catch (error) {
      if (error instanceof Response) {
        return error;
      }
      console.error("Route handler error:", error);
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 }
      );
    }
  };
}
