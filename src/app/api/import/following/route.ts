import { NextResponse } from "next/server";
import { requireAuthWithToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchFromGitHub } from "@/lib/github-client";

export const maxDuration = 60;

const GITHUB_API_BASE = "https://api.github.com";

export async function POST() {
  try {
    const session = await requireAuthWithToken();
    const token = session.accessToken!;

    // Fetch all users the authenticated user follows (paginated)
    const following: string[] = [];
    let url: string | null = `${GITHUB_API_BASE}/user/following?per_page=100`;

    while (url) {
      const response = await fetchFromGitHub(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github.v3+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });

      if (!response.ok) {
        const body = await response.text();
        console.error(
          `GitHub /user/following failed: ${response.status} ${response.statusText}`,
          body
        );
        return NextResponse.json(
          {
            error: `GitHub API returned ${response.status}. You may need to log out and log back in to grant the required 'user:follow' scope.`,
            githubStatus: response.status,
          },
          { status: 502 }
        );
      }

      const users: Array<{ login: string }> = await response.json();
      for (const user of users) {
        following.push(user.login);
      }

      // Parse next page from Link header
      const linkHeader = response.headers.get("link");
      url = parseLinkNext(linkHeader);
    }

    if (following.length === 0) {
      return NextResponse.json({ success: true, imported: 0, total: 0 });
    }

    // Get existing followed users to avoid unnecessary writes
    const existing = await prisma.followedUser.findMany({
      where: { userId: session.user.id },
      select: { login: true },
    });
    const existingSet = new Set(existing.map((u) => u.login));

    const toCreate = following.filter((login) => !existingSet.has(login));

    if (toCreate.length > 0) {
      await prisma.$transaction(
        toCreate.map((login) =>
          prisma.followedUser.upsert({
            where: { userId_login: { userId: session.user.id, login } },
            update: {},
            create: { userId: session.user.id, login },
          })
        )
      );
    }

    return NextResponse.json({
      success: true,
      imported: toCreate.length,
      total: following.length,
    });
  } catch (error: unknown) {
    if (error instanceof NextResponse) return error;
    console.error("Error syncing following:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to sync following",
      },
      { status: 500 }
    );
  }
}

function parseLinkNext(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/<([^>]+)>;\s*rel="next"/);
  return match ? match[1] : null;
}
