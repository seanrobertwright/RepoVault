import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

/** The part of Octokit's GraphQL error this route reads. */
interface GraphQLErrorResponse {
  errors?: Array<{ message?: string }>;
}

export const GET = withGitHubSession(
  async (
    req: NextRequest,
    octokit,
    _session
  ) => {
    const login = req.nextUrl.pathname.split("/").at(-2);
    if (!login) {
      return NextResponse.json(
        { error: "login parameter required" },
        { status: 400 }
      );
    }

    try {
      const response = await octokit.graphql<{
        user: {
          contributionsCollection: {
            contributionCalendar: {
              totalContributions: number;
              weeks: Array<{
                contributionDays: Array<{
                  date: string;
                  contributionCount: number;
                  color: string;
                }>;
              }>;
            };
          };
        };
      }>(
        `query($login: String!) {
          user(login: $login) {
            contributionsCollection {
              contributionCalendar {
                totalContributions
                weeks {
                  contributionDays {
                    date
                    contributionCount
                    color
                  }
                }
              }
            }
          }
        }`,
        { login }
      );

      const calendar =
        response.user.contributionsCollection.contributionCalendar;

      return NextResponse.json({
        totalContributions: calendar.totalContributions,
        weeks: calendar.weeks.map((w) => ({
          contributionDays: w.contributionDays.map((d) => ({
            date: d.date,
            count: d.contributionCount,
            color: d.color,
          })),
        })),
      });
    } catch (error) {
      // GitHub returns GraphQL errors for orgs or non-existent users
      const isNotFound =
        (error as GraphQLErrorResponse | null)?.errors?.some((e) =>
          e.message?.includes("Could not resolve to a User")
        ) ?? false;

      if (isNotFound) {
        return NextResponse.json({
          totalContributions: 0,
          weeks: [],
        });
      }

      console.error("Contributions fetch error:", error);
      return NextResponse.json(
        { error: "Failed to fetch contributions" },
        { status: 500 }
      );
    }
  }
);
