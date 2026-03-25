import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");

  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo parameters required" },
      { status: 400 }
    );
  }

  // Fetch all stats endpoints in parallel
  const [contributorsRes, commitActivityRes, codeFrequencyRes, languagesRes] =
    await Promise.all([
      octokit.rest.repos
        .getContributorsStats({ owner, repo })
        .catch((e: unknown) => ({ status: (e as { status?: number }).status ?? 500, data: null })),
      octokit.rest.repos
        .getCommitActivityStats({ owner, repo })
        .catch((e: unknown) => ({ status: (e as { status?: number }).status ?? 500, data: null })),
      octokit.rest.repos
        .getCodeFrequencyStats({ owner, repo })
        .catch((e: unknown) => ({ status: (e as { status?: number }).status ?? 500, data: null })),
      octokit.rest.repos
        .listLanguages({ owner, repo })
        .catch((e: unknown) => ({ status: (e as { status?: number }).status ?? 500, data: null })),
    ]);

  // If any stat is still computing (202), tell client to retry
  if (
    contributorsRes.status === 202 ||
    commitActivityRes.status === 202 ||
    codeFrequencyRes.status === 202
  ) {
    return NextResponse.json({
      status: "computing",
      retryAfter: 2,
    });
  }

  return NextResponse.json({
    status: "ready",
    contributors: contributorsRes.data ?? [],
    commitActivity: commitActivityRes.data ?? [],
    codeFrequency: codeFrequencyRes.data ?? [],
    languages: languagesRes.data ?? {},
  });
});
