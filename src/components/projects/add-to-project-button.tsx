"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Plus, ArrowLeft, Loader2, FolderPlus, Check } from "lucide-react";
import {
  STATUS_CONFIG,
  type RepoStatus,
} from "@/components/projects/project-status-badge";
import type {
  ErrorBody,
  NewProject,
  NewProjectRepos,
  Project as SavedProject,
  ProjectWithRepos,
} from "@/generated/api-types";

interface Project {
  id: string;
  name: string;
  repoCount: number;
}

interface AddToProjectButtonProps {
  repoId: string;
  repoFullName?: string;
  existingProjectIds?: string[];
  onAdded?: (projectId: string) => void;
  variant?: "icon" | "button";
  bulkRepoIds?: string[];
}

type Step = "closed" | "pick-project" | "pick-status";

export function AddToProjectButton({
  repoId,
  repoFullName,
  existingProjectIds = [],
  onAdded,
  variant = "icon",
  bulkRepoIds,
}: AddToProjectButtonProps) {
  const [step, setStep] = useState<Step>("closed");
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [flash, setFlash] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const newProjectInputRef = useRef<HTMLInputElement>(null);

  const isBulk = bulkRepoIds && bulkRepoIds.length > 0;
  const buttonLabel = isBulk
    ? `Add ${bulkRepoIds!.length} to Project`
    : "Add to Project";

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/projects");
      if (res.ok) {
        const data: ProjectWithRepos[] = await res.json();
        setProjects(
          data.map((p) => ({
            id: p.id,
            name: p.name,
            repoCount: p.repoCount,
          }))
        );
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  const openDropdown = useCallback(() => {
    setStep("pick-project");
    setSelectedProjectId(null);
    setShowNewProject(false);
    setNewProjectName("");
    fetchProjects();
  }, [fetchProjects]);

  const close = useCallback(() => {
    setStep("closed");
    setSelectedProjectId(null);
    setShowNewProject(false);
    setNewProjectName("");
  }, []);

  // Close on outside click
  useEffect(() => {
    if (step === "closed") return;
    const handler = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        close();
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [step, close]);

  // Close on Escape
  useEffect(() => {
    if (step === "closed") return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [step, close]);

  // Focus new project input
  useEffect(() => {
    if (showNewProject && newProjectInputRef.current) {
      newProjectInputRef.current.focus();
    }
  }, [showNewProject]);

  const selectProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    setStep("pick-status");
  };

  const handleCreateProject = async () => {
    if (!newProjectName.trim() || creatingProject) return;
    setCreatingProject(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newProjectName.trim(), description: "" } satisfies NewProject),
      });
      if (res.ok) {
        const newProject: SavedProject = await res.json();
        setProjects((prev) => [
          ...prev,
          {
            id: newProject.id,
            name: newProject.name,
            repoCount: 0,
          },
        ]);
        setShowNewProject(false);
        setNewProjectName("");
        // Auto-select and go to status picker
        selectProject(newProject.id);
      }
    } catch {
      // silent
    } finally {
      setCreatingProject(false);
    }
  };

  const handleStatusPick = async (status: RepoStatus) => {
    if (!selectedProjectId || adding) return;
    setAdding(true);
    try {
      const body: NewProjectRepos = isBulk
        ? {
            repos: bulkRepoIds!.map((rid) => ({ repoId: rid, status })),
          }
        : repoFullName && repoId.startsWith("github:")
        ? { repoFullName, status }
        : { repoId, status };

      const res = await fetch(`/api/projects/${selectedProjectId}/repos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        close();
        // Green flash animation
        setFlash(true);
        setTimeout(() => setFlash(false), 1000);
        onAdded?.(selectedProjectId);
      } else {
        const err: Partial<ErrorBody> = await res.json().catch(() => ({}));
        console.error("Add to project failed:", err.error || "Unknown error");
      }
    } catch {
      // silent
    } finally {
      setAdding(false);
    }
  };

  const existingSet = new Set(existingProjectIds);

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (step === "closed") openDropdown();
          else close();
        }}
        className={`inline-flex items-center gap-1.5 text-xs font-medium rounded-lg transition-all ${
          flash
            ? "bg-chart-5/20 border-chart-5/50 text-chart-5 shadow-[var(--glow-muted)]"
            : variant === "icon"
            ? "text-muted-foreground hover:text-ring border border-ring/20 hover:border-ring/40 px-2 py-1.5"
            : "text-ring bg-ring/10 border border-ring/20 hover:bg-ring/20 px-3 py-1.5"
        }`}
        title={buttonLabel}
        style={
          flash
            ? {
                animation: "addFlash 1s ease-out",
              }
            : undefined
        }
      >
        {flash ? (
          <Check className="w-3.5 h-3.5" />
        ) : (
          <FolderPlus className="w-3.5 h-3.5" />
        )}
        {variant === "button" && (
          <span>{flash ? "Added!" : buttonLabel}</span>
        )}
      </button>

      {/* Dropdown */}
      {step !== "closed" && (
        <div
          className="absolute z-50 mt-2 right-0 w-64 bg-card border border-ring/30 rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] overflow-hidden"
          role="presentation"
          onClick={(e) => e.stopPropagation()}
        >
          {step === "pick-project" && (
            <div className="flex flex-col">
              <div className="px-3 py-2 border-b border-ring/10">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold">
                  Select Project
                </p>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="w-4 h-4 text-ring animate-spin" />
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto">
                  {projects.length === 0 && (
                    <div className="px-3 py-4 text-xs text-muted-foreground text-center">
                      No projects yet. Create one below!
                    </div>
                  )}
                  {projects.map((p) => {
                    const isDisabled = existingSet.has(p.id);
                    return (
                      <button
                        key={p.id}
                        onClick={() => !isDisabled && selectProject(p.id)}
                        disabled={isDisabled}
                        className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between transition-colors ${
                          isDisabled
                            ? "text-muted-foreground/50 cursor-not-allowed"
                            : "text-foreground hover:bg-ring/10 cursor-pointer"
                        }`}
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="truncate">{p.name}</span>
                          <span className="text-[10px] text-muted-foreground">
                            {p.repoCount} {p.repoCount === 1 ? "repo" : "repos"}
                          </span>
                        </div>
                        {isDisabled && (
                          <span className="text-[10px] text-muted-foreground/60 shrink-0 ml-2">
                            Already added
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* New Project */}
              <div className="border-t border-ring/10 px-3 py-2">
                {showNewProject ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={newProjectInputRef}
                      type="text"
                      value={newProjectName}
                      onChange={(e) => setNewProjectName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleCreateProject();
                        if (e.key === "Escape") {
                          setShowNewProject(false);
                          setNewProjectName("");
                        }
                      }}
                      placeholder="Project name"
                      className="flex-1 bg-background border border-ring/20 rounded-lg px-2 py-1.5 text-xs text-foreground placeholder-muted-foreground/50 outline-none focus:border-ring/50 transition-all"
                    />
                    <button
                      onClick={handleCreateProject}
                      disabled={creatingProject || !newProjectName.trim()}
                      className="px-2 py-1.5 rounded-lg bg-ring/10 border border-ring/30 text-ring text-xs hover:bg-ring/20 transition-all disabled:opacity-40"
                    >
                      {creatingProject ? "..." : "Create"}
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowNewProject(true)}
                    className="w-full flex items-center gap-1.5 text-xs text-ring hover:text-ring/80 transition-colors py-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New Project
                  </button>
                )}
              </div>
            </div>
          )}

          {step === "pick-status" && (
            <div className="flex flex-col">
              <div className="px-3 py-2 border-b border-ring/10 flex items-center gap-2">
                <button
                  onClick={() => setStep("pick-project")}
                  className="p-0.5 text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold">
                  Set Status
                </p>
              </div>

              {adding ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="w-4 h-4 text-ring animate-spin" />
                </div>
              ) : (
                <div>
                  {(
                    Object.entries(STATUS_CONFIG) as [
                      RepoStatus,
                      (typeof STATUS_CONFIG)[RepoStatus],
                    ][]
                  ).map(([status, config]) => (
                    <button
                      key={status}
                      onClick={() => handleStatusPick(status)}
                      className="w-full text-left px-3 py-2.5 text-sm flex items-center gap-2 hover:bg-ring/10 transition-colors"
                    >
                      <span
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium"
                        style={{
                          border: `1px solid ${config.color}40`,
                          backgroundColor: `${config.color}15`,
                          color: config.color,
                        }}
                      >
                        <span>{config.emoji}</span>
                        {config.label}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Flash animation keyframes */}
      <style>{`
        @keyframes addFlash {
          0% {
            box-shadow: 0 0 12px oklch(from var(--chart-5) l c h / 0.3);
          }
          50% {
            box-shadow: 0 0 20px oklch(from var(--chart-5) l c h / 0.5);
          }
          100% {
            box-shadow: none;
          }
        }
      `}</style>
    </div>
  );
}
