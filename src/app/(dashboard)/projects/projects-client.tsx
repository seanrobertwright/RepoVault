"use client";

import { useState, useCallback } from "react";
import { Plus, FolderKanban, Eye, EyeOff } from "lucide-react";
import {
  ProjectCard,
  type ProjectCardData,
} from "@/components/projects/project-card";
import { CreateProjectModal } from "@/components/projects/create-project-modal";

interface ProjectsClientProps {
  initialProjects: ProjectCardData[];
}

export function ProjectsClient({ initialProjects }: ProjectsClientProps) {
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
          data.map((p: any) => ({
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

  const handleCreated = (project: any) => {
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
          <h1
            className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
            style={{ textShadow: "0 0 20px rgba(180, 77, 255, 0.3)" }}
          >
            Projects
          </h1>
          <p className="text-sm text-[#8888aa] mt-1">
            Curate repos you use or plan to use in your projects
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={toggleArchived}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-all duration-300 ${
              showArchived
                ? "border-[#00f0ff]/30 text-[#00f0ff] bg-[#00f0ff]/10"
                : "border-[#8888aa]/20 text-[#8888aa] hover:text-[#e0e0ff] hover:border-[#e0e0ff]/20"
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
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#ff2d95]/15 border border-[#ff2d95]/40 text-[#ff2d95] text-sm font-semibold hover:bg-[#ff2d95]/25 hover:shadow-[0_0_20px_rgba(255,45,149,0.3)] transition-all duration-300"
          >
            <Plus className="w-4 h-4" />
            New Project
          </button>
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-[#8888aa]">
          Loading...
        </div>
      ) : projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 mb-4 rounded-full bg-[#16162a] border border-[#b44dff]/20 flex items-center justify-center">
            <FolderKanban className="w-8 h-8 text-[#b44dff]" />
          </div>
          <h3 className="text-[#e0e0ff] font-semibold text-lg mb-1">
            No projects yet
          </h3>
          <p className="text-[#8888aa] text-sm max-w-xs mb-4">
            Create a project to start curating repositories you use or plan to
            use in your work.
          </p>
          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#ff2d95]/15 border border-[#ff2d95]/40 text-[#ff2d95] text-sm font-semibold hover:bg-[#ff2d95]/25 hover:shadow-[0_0_20px_rgba(255,45,149,0.3)] transition-all duration-300"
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
