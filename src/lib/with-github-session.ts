import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { createGitHubClient, type Octokit } from "@/lib/github-client";
import { logger } from "@/lib/logger";

type GitHubRouteHandler = (
  req: NextRequest,
  octokit: Octokit,
  session: SessionWithToken
) => Promise<NextResponse>;

export function withGitHubSession(handler: GitHubRouteHandler) {
  return async (req: NextRequest, _context?: unknown) => {
    const start = Date.now();
    const route = `${req.method} ${req.nextUrl.pathname}`;

    try {
      const session = (await auth()) as SessionWithToken | null;
      if (!session?.user?.id) {
        logger.warn("auth_no_token", { route });
        return NextResponse.json(
          { error: "Unauthorized" },
          { status: 401 }
        );
      }
      const accessToken = await getGitHubAccessToken(session.user.id);
      if (!accessToken) {
        logger.warn("auth_no_token", { route });
        return NextResponse.json(
          { error: "Unauthorized" },
          { status: 401 }
        );
      }
      const octokit = createGitHubClient(accessToken);
      const response = await handler(req, octokit, session);

      logger.info("route_ok", {
        route,
        status: response.status,
        durationMs: Date.now() - start,
      });
      return response;
    } catch (error) {
      if (error instanceof Response) {
        return error;
      }

      logger.error("route_error", {
        route,
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : undefined,
        durationMs: Date.now() - start,
      });
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 }
      );
    }
  };
}
