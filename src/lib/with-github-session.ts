import { NextRequest, NextResponse } from "next/server";
import { Octokit } from "@octokit/rest";
import { auth, type SessionWithToken } from "@/lib/auth";

type HandlerContext = {
  octokit: Octokit;
  session: SessionWithToken;
  req: NextRequest;
};

type RouteHandler = (ctx: HandlerContext) => Promise<NextResponse>;

/**
 * Wraps an API route handler with GitHub session authentication.
 * Provides an authenticated Octokit instance to the handler.
 */
export function withGitHubSession(handler: RouteHandler) {
  return async (req: NextRequest) => {
    try {
      const session = (await auth()) as SessionWithToken | null;
      if (!session?.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const octokit = new Octokit({ auth: session.accessToken });

      return await handler({ octokit, session, req });
    } catch (error: unknown) {
      const status = (error as { status?: number }).status;
      if (status === 404) {
        return NextResponse.json(
          { error: "Not found" },
          { status: 404 }
        );
      }
      if (status === 429) {
        return NextResponse.json(
          { error: "Rate limit exceeded" },
          { status: 429 }
        );
      }
      console.error("GitHub API error:", error);
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 }
      );
    }
  };
}
