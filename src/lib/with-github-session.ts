import { NextRequest, NextResponse } from "next/server";
import {
  auth,
  getGitHubAccessToken,
  githubReauthRequired,
  type SessionWithToken,
} from "@/lib/auth";
import { createGitHubClient, type Octokit } from "@/lib/github-client";
import { logger } from "@/lib/logger";

type GitHubRouteHandler = (
  req: NextRequest,
  octokit: Octokit,
  session: SessionWithToken
) => Promise<NextResponse>;

function getHttpStatus(error: unknown): number | null {
  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
  ) {
    return error.status;
  }
  return null;
}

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
        return githubReauthRequired();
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

      const status = getHttpStatus(error);
      // GitHub refused the token, which fetchFromGitHub has already forgotten.
      if (status === 401) {
        logger.warn("auth_github_refused_token", { route, durationMs: Date.now() - start });
        return githubReauthRequired();
      }
      if (status !== null && status >= 400 && status < 500) {
        const message =
          error instanceof Error && error.message
            ? error.message
            : "GitHub API request failed";
        logger.warn("route_client_error", {
          route,
          status,
          error: message,
          durationMs: Date.now() - start,
        });
        return NextResponse.json({ error: message }, { status });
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
