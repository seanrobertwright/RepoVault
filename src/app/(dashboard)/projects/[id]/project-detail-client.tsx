"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Package, Plus, Check, X } from "lucide-react";
import { TechStackBar } from "@/components/projects/tech-stack-bar";
import {
  ProjectRepoCard,
  type ProjectRepoData,
} from "@/components/projects/project-repo-card";
import type { RepoStatus } from "@/components/projects/project-status-badge";
import { useToast } from "@/components/ui/toast";

interface ProjectInfo {
  id: string;
  name: string;
  description: string | null;
  repoCount: number;
  updatedAt: string;
}

interface ProjectDetailClientProps {
  project: ProjectInfo;
  projectRepos: ProjectRepoData[];
  projectCounts: Record<string, number>;
}

function InlineEdit({
  value,
  onSave,
  className,
  tag: Tag = "span",
}: {
  value: string;
  onSave: (val: string) => void;
  className?: string;
  tag?: "h1" | "span" | "p";
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const handleSave = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) {
      onSave(trimmed);
    } else {
      setDraft(value);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={handleSave}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSave();
            if (e.key === "Escape") {
              setDraft(value);
              setEditing(false);
            }
          }}
          className={`bg-transparent border-b border-[#b44dff] outline-none text-[#e0e0ff] ${className ?? ""}`}
        />
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleSave}
          className="p-0.5 text-[#39ff14] hover:text-[#39ff14]/80"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setDraft(value);
            setEditing(false);
          }}
          className="p-0.5 text-[#8888aa] hover:text-[#ff2d95]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <Tag
      onClick={() => setEditing(true)}
      className={`cursor-pointer hover:text-[#b44dff] transition-colors ${className ?? ""}`}
      title="Click to edit"
    >
      {value}
    </Tag>
  );
}

export function ProjectDetailClient({
  project,
  projectRepos: initialRepos,
  projectCounts,
}: ProjectDetailClientProps) {
  const [repos, setRepos] = useState<ProjectRepoData[]>(initialRepos);
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const { showToast } = useToast();

  const handleNameSave = useCallback(
    async (newName: string) => {
      setName(newName);
      await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName }),
      });
    },
    [project.id]
  );

  const handleDescriptionSave = useCallback(
    async (newDesc: string) => {
      setDescription(newDesc);
      await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: newDesc || null }),
      });
    },
    [project.id]
  );

  const handleStatusChange = useCallback(
    async (repoId: string, newStatus: RepoStatus) => {
      setRepos((prev) =>
        prev.map((pr) =>
          pr.repo.id === repoId ? { ...pr, status: newStatus } : pr
        )
      );
      await fetch(`/api/projects/${project.id}/repos/${repoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
    },
    [project.id]
  );

  const handleNotesSave = useCallback(
    (repoId: string, notes: string) => {
      setRepos((prev) =>
        prev.map((pr) =>
          pr.repo.id === repoId ? { ...pr, notes } : pr
        )
      );
      // API call happens in the card component
    },
    []
  );

  const handleRemove = useCallback(
    async (repoId: string, previousStatus: string) => {
      const removedRepo = repos.find((pr) => pr.repo.id === repoId);
      if (!removedRepo) return;

      // Optimistic removal
      setRepos((prev) => prev.filter((pr) => pr.repo.id !== repoId));

      // Call API
      await fetch(`/api/projects/${project.id}/repos`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoId }),
      });

      // Show undo toast
      showToast({
        type: "info",
        message: `Removed ${removedRepo.repo.fullName}`,
        action: {
          label: "Undo",
          onClick: async () => {
            // Re-add via API
            await fetch(`/api/projects/${project.id}/repos`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                repoId,
                status: previousStatus,
              }),
            });
            // Restore in local state
            setRepos((prev) => [...prev, removedRepo]);
          },
        },
      });
    },
    [repos, project.id, showToast]
  );

  const techRepos = repos.map((pr) => ({
    language: pr.repo.language,
    topics: pr.repo.topics,
  }));

  return (
    <div className="flex flex-col gap-6">
      {/* Back link */}
      <Link
        href="/projects"
        className="inline-flex items-center gap-1.5 text-sm text-[#8888aa] hover:text-[#b44dff] transition-colors w-fit"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Projects
      </Link>

      {/* Stats header */}
      <div className="space-y-2">
        <InlineEdit
          value={name}
          onSave={handleNameSave}
          tag="h1"
          className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
        />
        <InlineEdit
          value={description || "Add a description..."}
          onSave={handleDescriptionSave}
          tag="p"
          className={`text-sm ${description ? "text-[#8888aa]" : "text-[#666680] italic"}`}
        />
        <div className="flex items-center gap-4 text-xs text-[#8888aa]">
          <span>
            {repos.length} {repos.length === 1 ? "repo" : "repos"}
          </span>
          <span>Updated {new Date(project.updatedAt).toLocaleDateString()}</span>
        </div>
      </div>

      {/* Tech stack bar */}
      <TechStackBar repos={techRepos} />

      {/* Add repos button (placeholder for Plan 04) */}
      <div>
        <button
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#b44dff]/10 text-[#b44dff] border border-[#b44dff]/20 hover:bg-[#b44dff]/20 transition-colors text-sm font-medium"
          onClick={() =>
            showToast({ type: "info", message: "Add repos coming in next update" })
          }
        >
          <Plus className="w-4 h-4" />
          Add Repos
        </button>
      </div>

      {/* Repo card grid or empty state */}
      {repos.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {repos
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((pr) => (
              <ProjectRepoCard
                key={pr.id}
                projectId={project.id}
                projectRepo={pr}
                projectCount={projectCounts[pr.repo.id] ?? 0}
                onStatusChange={handleStatusChange}
                onNotesSave={handleNotesSave}
                onRemove={handleRemove}
              />
            ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Package className="w-12 h-12 text-[#8888aa]/40 mb-4" />
          <h3 className="text-lg font-semibold text-[#e0e0ff] mb-2">
            No repos yet
          </h3>
          <p className="text-sm text-[#8888aa] max-w-md mb-4">
            Add repos from your vault to start building this project&apos;s
            knowledgebase
          </p>
          <button
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#b44dff]/10 text-[#b44dff] border border-[#b44dff]/20 hover:bg-[#b44dff]/20 transition-colors text-sm font-medium"
            onClick={() =>
              showToast({
                type: "info",
                message: "Add repos coming in next update",
              })
            }
          >
            <Plus className="w-4 h-4" />
            Add Repos
          </button>
        </div>
      )}
    </div>
  );
}
