import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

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
      console.error("Contributions fetch error:", error);
      return NextResponse.json(
        { error: "Failed to fetch contributions" },
        { status: 500 }
      );
    }
  }
);
