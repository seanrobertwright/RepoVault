"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Plus, ArrowLeft, Loader2, FolderPlus, Check } from "lucide-react";
import {
  STATUS_CONFIG,
  type RepoStatus,
} from "@/components/projects/project-status-badge";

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
        const data = await res.json();
        setProjects(
          data.map((p: any) => ({
            id: p.id,
            name: p.name,
            repoCount: p.repoCount ?? p._count?.projectRepos ?? 0,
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
        body: JSON.stringify({ name: newProjectName.trim(), description: "" }),
      });
      if (res.ok) {
        const newProject = await res.json();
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
      const body = isBulk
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
        const err = await res.json().catch(() => ({}));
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
            ? "bg-[#39ff14]/20 border-[#39ff14]/50 text-[#39ff14] shadow-[0_0_12px_rgba(57,255,20,0.3)]"
            : variant === "icon"
            ? "text-[#8888aa] hover:text-[#b44dff] border border-[#b44dff]/20 hover:border-[#b44dff]/40 px-2 py-1.5"
            : "text-[#b44dff] bg-[#b44dff]/10 border border-[#b44dff]/20 hover:bg-[#b44dff]/20 px-3 py-1.5"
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
          className="absolute z-50 mt-2 right-0 w-64 bg-[#16162a] border border-[#b44dff]/30 rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {step === "pick-project" && (
            <div className="flex flex-col">
              <div className="px-3 py-2 border-b border-[#b44dff]/10">
                <p className="text-[10px] text-[#8888aa] uppercase tracking-wider font-bold">
                  Select Project
                </p>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="w-4 h-4 text-[#b44dff] animate-spin" />
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto">
                  {projects.length === 0 && (
                    <div className="px-3 py-4 text-xs text-[#8888aa] text-center">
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
                            ? "text-[#8888aa]/50 cursor-not-allowed"
                            : "text-[#e0e0ff] hover:bg-[#b44dff]/10 cursor-pointer"
                        }`}
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="truncate">{p.name}</span>
                          <span className="text-[10px] text-[#8888aa]">
                            {p.repoCount} {p.repoCount === 1 ? "repo" : "repos"}
                          </span>
                        </div>
                        {isDisabled && (
                          <span className="text-[10px] text-[#8888aa]/60 shrink-0 ml-2">
                            Already added
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* New Project */}
              <div className="border-t border-[#b44dff]/10 px-3 py-2">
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
                      className="flex-1 bg-[#0a0a14] border border-[#b44dff]/20 rounded-lg px-2 py-1.5 text-xs text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#b44dff]/50 transition-all"
                    />
                    <button
                      onClick={handleCreateProject}
                      disabled={creatingProject || !newProjectName.trim()}
                      className="px-2 py-1.5 rounded-lg bg-[#b44dff]/10 border border-[#b44dff]/30 text-[#b44dff] text-xs hover:bg-[#b44dff]/20 transition-all disabled:opacity-40"
                    >
                      {creatingProject ? "..." : "Create"}
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowNewProject(true)}
                    className="w-full flex items-center gap-1.5 text-xs text-[#b44dff] hover:text-[#b44dff]/80 transition-colors py-1"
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
              <div className="px-3 py-2 border-b border-[#b44dff]/10 flex items-center gap-2">
                <button
                  onClick={() => setStep("pick-project")}
                  className="p-0.5 text-[#8888aa] hover:text-[#e0e0ff] transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <p className="text-[10px] text-[#8888aa] uppercase tracking-wider font-bold">
                  Set Status
                </p>
              </div>

              {adding ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="w-4 h-4 text-[#b44dff] animate-spin" />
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
                      className="w-full text-left px-3 py-2.5 text-sm flex items-center gap-2 hover:bg-[#b44dff]/10 transition-colors"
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
      <style jsx>{`
        @keyframes addFlash {
          0% {
            box-shadow: 0 0 12px rgba(57, 255, 20, 0.3);
          }
          50% {
            box-shadow: 0 0 20px rgba(57, 255, 20, 0.5);
          }
          100% {
            box-shadow: none;
          }
        }
      `}</style>
    </div>
  );
}
