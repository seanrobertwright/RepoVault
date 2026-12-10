import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { logger } from "@/lib/logger";

// GET /api/repos — list repos with search/filter params
export async function GET(request: NextRequest) {
  try {
    const session = await requireAuth();
    const userId = session.user.id;
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const language = searchParams.get("language") || "";
    const source = searchParams.get("source") || "";
    const tagId = searchParams.get("tagId") || "";
    const collectionId = searchParams.get("collectionId") || "";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "30", 10);
    const skip = (page - 1) * limit;

    // Build where clause
    const where: Record<string, unknown> = {
      userId,
    };

    if (search) {
      where.OR = [
        { name: { contains: search } },
        { fullName: { contains: search } },
        { description: { contains: search } },
        { owner: { contains: search } },
      ];
    }

    if (language) {
      where.language = language;
    }

    if (source) {
      where.source = source;
    }

    if (tagId) {
      where.repoTags = {
        some: { tagId, tag: { userId } },
      };
    }

    if (collectionId) {
      where.repoCollections = {
        some: { collectionId, collection: { userId } },
      };
    }

    const [repos, total] = await Promise.all([
      prisma.repo.findMany({
        where,
        include: {
          // Other users can have these repos in their collections too.
          repoTags: { where: { tag: { userId } }, include: { tag: true } },
          repoCollections: {
            where: { collection: { userId } },
            include: { collection: true },
          },
        },
        orderBy: { stargazersCount: "desc" },
        skip,
        take: limit,
      }),
      prisma.repo.count({ where }),
    ]);

    return NextResponse.json({
      repos,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    if (error instanceof Response) return error;
    logger.error("route_error", {
      route: "GET /api/repos",
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : undefined,
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
