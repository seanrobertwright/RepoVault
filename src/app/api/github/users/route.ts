import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";
import { prisma } from "@/lib/prisma";

export const GET = withGitHubSession(async (req, octokit, session) => {
  const search = req.nextUrl.searchParams.get("search");
  const login = req.nextUrl.searchParams.get("login");
  const suggest = req.nextUrl.searchParams.get("suggest");

  // Search users by query
  if (search) {
    if (search.length < 2) {
      return NextResponse.json({ users: [] });
    }
    try {
      const { data } = await octokit.rest.search.users({
        q: search,
        per_page: 10,
      });
      const users = data.items.map((u) => ({
        login: u.login,
        avatar_url: u.avatar_url,
        name: (u as Record<string, unknown>).name || null,
        bio: (u as Record<string, unknown>).bio || null,
        public_repos: (u as Record<string, unknown>).public_repos || 0,
        followers: (u as Record<string, unknown>).followers || 0,
      }));
      return NextResponse.json({ users });
    } catch (error) {
      console.error("GitHub user search error:", error);
      return NextResponse.json(
        { error: "Failed to search users" },
        { status: 500 }
      );
    }
  }

  // Fetch single user profile with pinned repos
  if (login) {
    try {
      const { data: user } = await octokit.rest.users.getByUsername({
        username: login,
      });

      // Fetch pinned repos via GraphQL
      let pinnedRepos: Array<{
        name: string;
        description: string | null;
        stargazerCount: number;
        primaryLanguage: { name: string; color: string } | null;
      }> = [];

      try {
        const graphqlResponse = await octokit.graphql<{
          user: {
            pinnedItems: {
              nodes: Array<{
                name: string;
                description: string | null;
                stargazerCount: number;
                primaryLanguage: { name: string; color: string } | null;
              }>;
            };
          };
        }>(
          `query($login: String!) {
            user(login: $login) {
              pinnedItems(first: 6, types: REPOSITORY) {
                nodes {
                  ... on Repository {
                    name
                    description
                    stargazerCount
                    primaryLanguage { name color }
                  }
                }
              }
            }
          }`,
          { login }
        );
        pinnedRepos = graphqlResponse.user.pinnedItems.nodes;
      } catch (gqlError) {
        console.error("GraphQL pinned repos error:", gqlError);
      }

      return NextResponse.json({
        login: user.login,
        avatar_url: user.avatar_url,
        name: user.name,
        bio: user.bio,
        public_repos: user.public_repos,
        followers: user.followers,
        following: user.following,
        company: user.company,
        location: user.location,
        blog: user.blog,
        pinnedRepos,
      });
    } catch (error) {
      console.error("GitHub user profile error:", error);
      return NextResponse.json(
        { error: "Failed to fetch user profile" },
        { status: 500 }
      );
    }
  }

  // Auto-suggest users from vault repos
  if (suggest === "true") {
    try {
      const userId = session.user.id;
      const repos = await prisma.repo.findMany({
        where: { userId },
        select: { owner: true },
      });

      // Get unique owners from vault repos
      const ownerSet = new Set<string>();
      for (const repo of repos) {
        ownerSet.add(repo.owner);
      }

      // Remove users already followed
      const followed = await prisma.followedUser.findMany({
        where: { userId },
        select: { login: true },
      });
      const followedSet = new Set(followed.map((f) => f.login));

      const suggestions = Array.from(ownerSet)
        .filter((owner) => !followedSet.has(owner))
        .slice(0, 10);

      // Fetch basic info for each suggestion
      const users = await Promise.all(
        suggestions.map(async (login) => {
          try {
            const { data: user } = await octokit.rest.users.getByUsername({
              username: login,
            });
            return {
              login: user.login,
              avatar_url: user.avatar_url,
              name: user.name,
              bio: user.bio,
              public_repos: user.public_repos,
              followers: user.followers,
            };
          } catch {
            return null;
          }
        })
      );

      return NextResponse.json({
        users: users.filter(Boolean),
      });
    } catch (error) {
      console.error("User suggestions error:", error);
      return NextResponse.json(
        { error: "Failed to get suggestions" },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ error: "Missing search, login, or suggest parameter" }, { status: 400 });
});
