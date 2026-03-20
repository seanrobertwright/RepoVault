import { NextRequest, NextResponse } from "next/server";
import { Octokit } from "@octokit/rest";
import { auth, type SessionWithToken } from "@/lib/auth";

type HandlerWithOctokit = (
  req: NextRequest,
  octokit: Octokit
) => Promise<NextResponse>;

export function withGitHubSession(handler: HandlerWithOctokit) {
  return async (req: NextRequest) => {
    try {
      const session = (await auth()) as SessionWithToken | null;
      if (!session?.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const octokit = new Octokit({ auth: session.accessToken });
      return await handler(req, octokit);
    } catch (error) {
      console.error("API route error:", error);
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 }
      );
    }
  };
}
