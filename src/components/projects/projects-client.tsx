"use client";

import { useState, useCallback } from "react";
import { Plus, FolderKanban, Eye, EyeOff } from "lucide-react";
import {
  ProjectCard,
  type ProjectCardData,
} from "@/components/projects/project-card";
import {
  CreateProjectModal,
  type CreatedProject,
} from "@/components/projects/create-project-modal";

/** The props of the project list, which `GET /api/pages/projects` returns. */
export interface ProjectsPageData {
  initialProjects: ProjectCardData[];
}

export function ProjectsClient({ initialProjects }: ProjectsPageData) {
  const [projects, setProjects] = useState<ProjectCardData[]>(initialProjects);
  const [modalOpen, setModalOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(false);

  const fetchProjects = useCallback(async (includeArchived: boolean) => {
    setLoading(true);
    try {
      const url = includeArchived
        ? "/api/projects?includeArchived=true"
        : "/api/projects";
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setProjects(
          data.map((p: ProjectCardData) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            isPinned: p.isPinned,
            isArchived: p.isArchived,
            repoCount: p.repoCount,
            previewRepos: p.previewRepos || [],
            updatedAt: p.updatedAt,
          }))
        );
      }
    } catch (err) {
      console.error("Failed to fetch projects:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  const toggleArchived = () => {
    const next = !showArchived;
    setShowArchived(next);
    fetchProjects(next);
  };

  const handleCreated = (project: CreatedProject) => {
    setProjects((prev) => [
      {
        id: project.id,
        name: project.name,
        description: project.description,
        isPinned: project.isPinned ?? false,
        isArchived: project.isArchived ?? false,
        repoCount: 0,
        previewRepos: [],
        updatedAt: project.updatedAt || new Date().toISOString(),
      },
      ...prev,
    ]);
    window.dispatchEvent(new Event("projects-changed"));
  };

  const handleUpdate = (id: string, data: Partial<ProjectCardData>) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...data } : p))
    );
  };

  const handleDelete = (id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    window.dispatchEvent(new Event("projects-changed"));
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground tracking-tight">
            Projects
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Curate repos you use or plan to use in your projects
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={toggleArchived}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-all duration-300 ${
              showArchived
                ? "border-primary/30 text-primary bg-primary/10"
                : "border-muted-foreground/20 text-muted-foreground hover:text-foreground hover:border-foreground/20"
            }`}
          >
            {showArchived ? (
              <EyeOff className="w-4 h-4" />
            ) : (
              <Eye className="w-4 h-4" />
            )}
            {showArchived ? "Hide Archived" : "Show Archived"}
          </button>
          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/15 border border-primary/40 text-primary text-sm font-semibold hover:bg-primary/25 hover:shadow-[var(--glow)] transition-all duration-300"
          >
            <Plus className="w-4 h-4" />
            New Project
          </button>
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          Loading...
        </div>
      ) : projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 mb-4 rounded-full bg-card border border-ring/20 flex items-center justify-center">
            <FolderKanban className="w-8 h-8 text-ring" />
          </div>
          <h3 className="text-foreground font-semibold text-lg mb-1">
            No projects yet
          </h3>
          <p className="text-muted-foreground text-sm max-w-xs mb-4">
            Create a project to start curating repositories you use or plan to
            use in your work.
          </p>
          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/15 border border-primary/40 text-primary text-sm font-semibold hover:bg-primary/25 hover:shadow-[var(--glow)] transition-all duration-300"
          >
            <Plus className="w-4 h-4" />
            Create Project
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onUpdate={handleUpdate}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      {/* Modal */}
      <CreateProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
