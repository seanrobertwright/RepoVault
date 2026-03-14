import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchTrendingRepos } from "@/lib/github";
import { exec } from "child_process";
import util from "util";

const execAsync = util.promisify(exec);

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const account = await prisma.account.findFirst({
      where: { userId: session.user.id, provider: "github" },
    });

    if (!account?.access_token) {
      return NextResponse.json({ error: "GitHub account not connected" }, { status: 403 });
    }

    // 1. Fetch user's existing repositories for context (Limit to 20 for speed)
    const userRepos = await prisma.repo.findMany({
      where: { userId: session.user.id },
      include: {
        repoTags: {
          include: { tag: true }
        }
      },
      take: 20,
    });

    const userInterests = userRepos.map(r => ({
      name: r.fullName,
      description: r.description,
      language: r.language,
      tags: r.repoTags.map(rt => rt.tag.name)
    }));

    // 2. Fetch top trending repositories from GitHub
    const trendingRepos = await fetchTrendingRepos(account.access_token, 30);

    // 3. Execute request to Python AI Agent
    let parsedData;
    try {
      // Create a 10-minute timeout for AI processing
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 600000);

      const pythonRes = await fetch("http://127.0.0.1:8008/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userInterests,
          trendingRepos: trendingRepos.map(r => ({
            fullName: r.fullName,
            description: r.description,
            language: r.language
          }))
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!pythonRes.ok) {
        throw new Error(`Python AI Agent error: ${pythonRes.statusText}`);
      }

      parsedData = await pythonRes.json();

      if (!parsedData?.recommendations || !Array.isArray(parsedData.recommendations)) {
        console.error("Unexpected response from Python AI Agent:", parsedData);
        return NextResponse.json({ error: "AI Agent returned an invalid response format." }, { status: 502 });
      }
    } catch (e: any) {
      if (e.name === 'AbortError') {
        return NextResponse.json({ error: "AI recommendation timed out. Please try again." }, { status: 504 });
      }
      console.error("Failed to get recommendations from Python backend:", e);
      return NextResponse.json({ error: "Python AI Agent is not responding. Please make sure it is running on port 8008." }, { status: 503 });
    }

    // Enrich recommendations with full repo data
    const enrichedRecommendations = parsedData.recommendations.map((rec: any) => {
      const fullRepo = trendingRepos.find(r => r.fullName === rec.fullName);
      return {
        ...fullRepo,
        reason: rec.reason
      };
    }).filter((r: any) => r.githubId); // Filter out any hallucinated repos

    return NextResponse.json({ recommendations: enrichedRecommendations });

  } catch (error: any) {
    console.error("Error generating trending repos:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
