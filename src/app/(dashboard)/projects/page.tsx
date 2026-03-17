import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { ProjectsClient } from "./projects-client";

export default async function ProjectsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  const projects = await prisma.project.findMany({
    where: {
      userId: session.user.id,
      isArchived: false,
    },
    include: {
      _count: {
        select: { projectRepos: true },
      },
      projectRepos: {
        take: 3,
        orderBy: { sortOrder: "asc" },
        include: {
          repo: {
            select: {
              name: true,
              language: true,
              fullName: true,
            },
          },
        },
      },
    },
    orderBy: [
      { isPinned: "desc" },
      { sortOrder: "asc" },
      { updatedAt: "desc" },
    ],
  });

  const formattedProjects = projects.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    isPinned: p.isPinned,
    isArchived: p.isArchived,
    repoCount: p._count.projectRepos,
    previewRepos: p.projectRepos.map((pr) => pr.repo),
    updatedAt: p.updatedAt.toISOString(),
  }));

  return <ProjectsClient initialProjects={formattedProjects} />;
}
