import type { ProjectDetailPageData } from "@/components/projects/project-detail-client";
import type { ProjectsPageData } from "@/components/projects/projects-client";
import { prisma } from "@/lib/prisma";
import { viewerRepoId } from "@/lib/saved-repos";

// A project can hold a repo that another user saved first. Both pages select only
// what GitHub shows of a repo, so they need no check of whose it is.

/** What the project list shows for this user: every project that is not archived. */
export async function loadProjectsPage(userId: string): Promise<ProjectsPageData> {
  const projects = await prisma.project.findMany({
    where: { userId, isArchived: false },
    include: {
      _count: { select: { projectRepos: true } },
      projectRepos: {
        take: 3,
        orderBy: { sortOrder: "asc" },
        include: { repo: { select: { name: true, language: true, fullName: true } } },
      },
    },
    orderBy: [{ isPinned: "desc" }, { sortOrder: "asc" }, { updatedAt: "desc" }],
  });

  return {
    initialProjects: projects.map((project) => ({
      id: project.id,
      name: project.name,
      description: project.description,
      isPinned: project.isPinned,
      isArchived: project.isArchived,
      repoCount: project._count.projectRepos,
      previewRepos: project.projectRepos.map(({ repo }) => repo),
      updatedAt: project.updatedAt.toISOString(),
    })),
  };
}

/** What a project's page shows. Null when the user has no project with this ID. */
export async function loadProjectDetailPage(
  userId: string,
  id: string,
): Promise<ProjectDetailPageData | null> {
  const project = await prisma.project.findUnique({
    where: { id, userId },
    include: {
      projectRepos: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          repoId: true,
          status: true,
          notes: true,
          sortOrder: true,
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
  if (!project) return null;

  // How many of the user's other projects each repo is in.
  const memberships = await prisma.projectRepo.groupBy({
    by: ["repoId"],
    where: {
      repoId: { in: project.projectRepos.map(({ repoId }) => repoId) },
      project: { userId },
    },
    _count: true,
  });

  return {
    project: {
      id: project.id,
      name: project.name,
      description: project.description,
      repoCount: project.projectRepos.length,
      updatedAt: project.updatedAt.toISOString(),
      isArchived: project.isArchived,
    },
    projectRepos: project.projectRepos.map(({ repo, ...membership }) => {
      const { userId: _owner, ...details } = repo;
      return { ...membership, repo: { ...details, viewerId: viewerRepoId(repo, userId) } };
    }),
    projectCounts: Object.fromEntries(
      memberships.map(({ repoId, _count }) => [repoId, _count - 1]),
    ),
  };
}
