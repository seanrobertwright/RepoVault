import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth, getGitHubAccessToken } from "@/lib/auth";
import { SessionWithToken } from "@/lib/auth";

const VALID_STATUSES = ["using", "evaluating", "planned", "deprecated"];

// POST /api/projects/[id]/repos — add repo(s) to project
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const accessToken = await getGitHubAccessToken(session.user.id);

  try {
    const { id } = await params;

    const project = await prisma.project.findUnique({
      where: { id },
      select: { userId: true },
    });

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (project.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();

    // Helper: resolve repoFullName to a repoId by looking up or auto-importing
    async function resolveRepoId(
      entry: { repoId?: string; repoFullName?: string; status: string }
    ): Promise<string | null> {
      if (entry.repoId) return entry.repoId;
      if (!entry.repoFullName) return null;

      // Look up by fullName
      const existing = await prisma.repo.findFirst({
        where: { fullName: entry.repoFullName },
        select: { id: true },
      });
      if (existing) return existing.id;

      // Auto-import from GitHub
      const [owner, name] = entry.repoFullName.split("/");
      if (!owner || !name) return null;

      try {
        const ghRes = await fetch(
          `https://api.github.com/repos/${entry.repoFullName}`,
          {
            headers: accessToken
              ? { Authorization: `token ${accessToken}` }
              : {},
          }
        );
        if (!ghRes.ok) return null;
        const ghRepo = await ghRes.json();

        const created = await prisma.repo.create({
          data: {
            githubId: ghRepo.id,
            fullName: ghRepo.full_name,
            name: ghRepo.name,
            owner: ghRepo.owner?.login || owner,
            description: ghRepo.description || null,
            url: ghRepo.html_url,
            language: ghRepo.language || null,
            stargazersCount: ghRepo.stargazers_count || 0,
            forksCount: ghRepo.forks_count || 0,
            source: "manual",
            userId: session.user!.id!,
          },
        });
        return created.id;
      } catch {
        return null;
      }
    }

    // Determine if single or bulk add
    const rawEntries = body.repos
      ? body.repos
      : [{ repoId: body.repoId, repoFullName: body.repoFullName, status: body.status }];

    // Resolve all entries (handle repoFullName -> repoId)
    const repoEntries: { repoId: string; status: string }[] = [];
    for (const entry of rawEntries) {
      const resolvedId = await resolveRepoId(entry);
      if (!resolvedId) {
        return NextResponse.json(
          { error: "repoId or repoFullName is required for each entry" },
          { status: 400 }
        );
      }
      repoEntries.push({ repoId: resolvedId, status: entry.status });
    }

    // Validate all entries
    for (const entry of repoEntries) {
      if (!entry.status || !VALID_STATUSES.includes(entry.status)) {
        return NextResponse.json(
          { error: `status must be one of: ${VALID_STATUSES.join(", ")}` },
          { status: 400 }
        );
      }
    }

    // Get current max sortOrder
    const maxSort = await prisma.projectRepo.aggregate({
      where: { projectId: id },
      _max: { sortOrder: true },
    });
    const startOrder = (maxSort._max.sortOrder ?? -1) + 1;

    if (repoEntries.length === 1) {
      const entry = repoEntries[0];
      const created = await prisma.projectRepo.create({
        data: {
          projectId: id,
          repoId: entry.repoId,
          status: entry.status,
          sortOrder: startOrder,
        },
      });
      return NextResponse.json(created, { status: 201 });
    }

    // Bulk add
    await prisma.projectRepo.createMany({
      data: repoEntries.map((entry, idx) => ({
        projectId: id,
        repoId: entry.repoId,
        status: entry.status,
        sortOrder: startOrder + idx,
      })),
    });

    return NextResponse.json(
      { success: true, added: repoEntries.length },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/projects/[id]/repos error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/projects/[id]/repos — remove repo from project
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const project = await prisma.project.findUnique({
      where: { id },
      select: { userId: true },
    });

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (project.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const { repoId } = body;

    if (!repoId) {
      return NextResponse.json(
        { error: "repoId is required" },
        { status: 400 }
      );
    }

    await prisma.projectRepo.delete({
      where: {
        projectId_repoId: {
          projectId: id,
          repoId,
        },
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/projects/[id]/repos error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
