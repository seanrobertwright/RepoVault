import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SessionWithToken } from "@/lib/auth";

const STATUS_EMOJI: Record<string, string> = {
  using: "&#x2705;",       // check mark
  evaluating: "&#x1F50D;", // magnifying glass
  planned: "&#x1F4CB;",    // clipboard
  deprecated: "&#x26A0;",  // warning
};

// Plain text emoji for markdown (no HTML entities)
const STATUS_EMOJI_MD: Record<string, string> = {
  using: "[USING]",
  evaluating: "[EVAL]",
  planned: "[PLANNED]",
  deprecated: "[DEPRECATED]",
};

// GET /api/projects/[id]/export — export project as Markdown or JSON
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") || "json";

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        projectRepos: {
          orderBy: { sortOrder: "asc" },
          include: {
            repo: {
              select: {
                fullName: true,
                name: true,
                owner: true,
                description: true,
                language: true,
                stargazersCount: true,
                url: true,
                topics: true,
              },
            },
          },
        },
      },
    });

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (project.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (format === "markdown") {
      const md = generateMarkdown(project);
      return new NextResponse(md, {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="${project.name.replace(/[^a-zA-Z0-9-_]/g, "_")}.md"`,
        },
      });
    }

    // JSON format
    const jsonExport = {
      name: project.name,
      description: project.description,
      isPinned: project.isPinned,
      isArchived: project.isArchived,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      techStack: deriveTechStack(project.projectRepos),
      repos: project.projectRepos.map((pr) => ({
        fullName: pr.repo.fullName,
        name: pr.repo.name,
        owner: pr.repo.owner,
        description: pr.repo.description,
        language: pr.repo.language,
        stars: pr.repo.stargazersCount,
        url: pr.repo.url,
        status: pr.status,
        notes: pr.notes,
        topics: pr.repo.topics ? JSON.parse(pr.repo.topics) : [],
      })),
    };

    return NextResponse.json(jsonExport);
  } catch (error) {
    console.error("GET /api/projects/[id]/export error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

interface ProjectRepoWithRepo {
  status: string;
  notes: string | null;
  repo: {
    fullName: string;
    name: string;
    owner: string;
    description: string | null;
    language: string | null;
    stargazersCount: number;
    url: string;
    topics: string | null;
  };
}

interface ProjectWithRepos {
  name: string;
  description: string | null;
  projectRepos: ProjectRepoWithRepo[];
}

function deriveTechStack(projectRepos: ProjectRepoWithRepo[]): string[] {
  const tech = new Set<string>();

  for (const pr of projectRepos) {
    if (pr.repo.language) {
      tech.add(pr.repo.language);
    }
    if (pr.repo.topics) {
      try {
        const topics = JSON.parse(pr.repo.topics) as string[];
        for (const t of topics) {
          tech.add(t);
        }
      } catch {
        // ignore parse errors
      }
    }
  }

  return Array.from(tech).sort();
}

function generateMarkdown(project: ProjectWithRepos): string {
  const lines: string[] = [];

  lines.push(`# ${project.name}`);
  lines.push("");

  if (project.description) {
    lines.push(project.description);
    lines.push("");
  }

  // Tech stack summary
  const techStack = deriveTechStack(project.projectRepos);
  if (techStack.length > 0) {
    lines.push("## Tech Stack");
    lines.push("");
    lines.push(techStack.join(", "));
    lines.push("");
  }

  // Repos grouped by status
  lines.push("## Repositories");
  lines.push("");

  const byStatus: Record<string, ProjectRepoWithRepo[]> = {};
  for (const pr of project.projectRepos) {
    if (!byStatus[pr.status]) {
      byStatus[pr.status] = [];
    }
    byStatus[pr.status].push(pr);
  }

  const statusOrder = ["using", "evaluating", "planned", "deprecated"];
  for (const status of statusOrder) {
    const repos = byStatus[status];
    if (!repos || repos.length === 0) continue;

    lines.push(`### ${STATUS_EMOJI_MD[status]} ${status.charAt(0).toUpperCase() + status.slice(1)}`);
    lines.push("");

    for (const pr of repos) {
      const stars = pr.repo.stargazersCount
        ? ` (${pr.repo.stargazersCount.toLocaleString()} stars)`
        : "";
      const lang = pr.repo.language ? ` | ${pr.repo.language}` : "";

      lines.push(`- **[${pr.repo.fullName}](${pr.repo.url})**${stars}${lang}`);

      if (pr.repo.description) {
        lines.push(`  ${pr.repo.description}`);
      }

      if (pr.notes) {
        lines.push(`  > ${pr.notes.replace(/\n/g, "\n  > ")}`);
      }

      lines.push("");
    }
  }

  return lines.join("\n");
}
