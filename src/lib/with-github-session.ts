import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

/**
 * Higher-order function that wraps an API route handler with GitHub session
 * authentication. Provides a lightweight "octokit-like" request helper that
 * uses the user's GitHub access token.
 */

interface OctokitLike {
  request: (
    route: string,
    options?: Record<string, unknown>
  ) => Promise<{ data: Record<string, unknown> }>;
}

export function withGitHubSession(
  handler: (req: NextRequest, octokit: OctokitLike) => Promise<NextResponse>
) {
  return async (req: NextRequest) => {
    const session = (await auth()) as SessionWithToken | null;
    if (!session?.accessToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const octokit: OctokitLike = {
      async request(route: string, options: Record<string, unknown> = {}) {
        // Parse route like "GET /search/{endpoint}"
        const [method, pathTemplate] = route.split(" ");
        let path = pathTemplate;

        // Replace path parameters like {endpoint}
        for (const [key, value] of Object.entries(options)) {
          if (path.includes(`{${key}}`)) {
            path = path.replace(`{${key}}`, String(value));
          }
        }

        // Build query string from remaining options (skip path params)
        const queryParams = new URLSearchParams();
        for (const [key, value] of Object.entries(options)) {
          if (!pathTemplate.includes(`{${key}}`)) {
            queryParams.set(key, String(value));
          }
        }

        const qs = queryParams.toString();
        const url = `https://api.github.com${path}${qs ? `?${qs}` : ""}`;

        const res = await fetch(url, {
          method: method || "GET",
          headers: {
            Authorization: `Bearer ${session.accessToken}`,
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
          },
        });

        if (!res.ok) {
          const error = new Error(`GitHub API error: ${res.status}`) as Error & {
            status: number;
          };
          error.status = res.status;
          throw error;
        }

        const data = await res.json();
        return { data };
      },
    };

    return handler(req, octokit);
  };
}
