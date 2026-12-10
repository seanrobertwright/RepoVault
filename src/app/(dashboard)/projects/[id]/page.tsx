import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { githubRepoId } from "@/lib/saved-repos";
import { ProjectDetailClient } from "./project-detail-client";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return notFound();
  }

  const { id } = await params;
  const userId = session.user.id;

  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      projectRepos: {
        orderBy: { sortOrder: "asc" },
        include: {
          repo: {
            select: {
              id: true,
              fullName: true,
              name: true,
              owner: true,
              description: true,
              language: true,
              stargazersCount: true,
              url: true,
              topics: true,
              userId: true,
            },
          },
        },
      },
    },
  });

  if (!project || project.userId !== userId) {
    return notFound();
  }

  // Build project counts: how many OTHER projects of this user each repo belongs to
  const repoIds = project.projectRepos.map((pr) => pr.repoId);
  const projectCounts: Record<string, number> = {};

  if (repoIds.length > 0) {
    const counts = await prisma.projectRepo.groupBy({
      by: ["repoId"],
      where: { repoId: { in: repoIds }, project: { userId } },
      _count: true,
    });

    for (const c of counts) {
      projectCounts[c.repoId] = c._count - 1;
    }
  }

  return (
    <ProjectDetailClient
      project={{
        id: project.id,
        name: project.name,
        description: project.description,
        repoCount: project.projectRepos.length,
        updatedAt: project.updatedAt.toISOString(),
        isArchived: project.isArchived,
      }}
      projectRepos={project.projectRepos.map((pr) => ({
        id: pr.id,
        repoId: pr.repoId,
        status: pr.status,
        notes: pr.notes,
        sortOrder: pr.sortOrder,
        repo: {
          id: pr.repo.id,
          viewerId: pr.repo.userId === userId ? pr.repo.id : githubRepoId(pr.repo),
          fullName: pr.repo.fullName,
          name: pr.repo.name,
          owner: pr.repo.owner,
          description: pr.repo.description,
          language: pr.repo.language,
          stargazersCount: pr.repo.stargazersCount,
          url: pr.repo.url,
          topics: pr.repo.topics,
        },
      }))}
      projectCounts={projectCounts}
    />
  );
}
