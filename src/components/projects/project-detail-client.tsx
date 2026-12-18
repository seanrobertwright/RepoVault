"use client";

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { Link } from "@/shell/link";
import { ArrowLeft, Package, Plus, Check, X, Search, Loader2, MoreHorizontal, Download, Archive, Trash2 } from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { TechStackBar } from "@/components/projects/tech-stack-bar";
import { type ProjectRepoData } from "@/lib/card-adapters";
import {
  ProjectStatusBadge,
  STATUS_CONFIG,
  type RepoStatus,
} from "@/components/projects/project-status-badge";
import { ProjectNotesEditor } from "@/components/projects/project-notes-editor";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useRouter } from "@/shell/navigation";
import { SortableRepoCard } from "@/components/projects/sortable-repo-card";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import { ExportProjectDialog } from "@/components/projects/export-project-dialog";
import { RepoCard, type RepoCardData } from "@/components/dashboard/repo-card";
import { projectRepoToCardData } from "@/lib/card-adapters";
import { SortDropdown } from "@/components/dashboard/sort-dropdown";
import { useLoadedState } from "@/hooks/use-loaded-state";
import { sortRepos } from "@/lib/sort-repos";
import { useDashboardStore } from "@/stores/dashboard-store";
import { focusOnMount } from "@/lib/a11y";
import type {
  NewProjectRepos,
  ProjectChanges,
  ProjectDetailPage,
  ProjectRepoChanges,
  ProjectRepoOrder,
  ProjectRepoRemoval,
} from "@/generated/api-types";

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
          className={`bg-transparent border-b border-ring outline-none text-foreground ${className ?? ""}`}
        />
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleSave}
          className="p-0.5 text-chart-5 hover:text-chart-5/80"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setDraft(value);
            setEditing(false);
          }}
          className="p-0.5 text-muted-foreground hover:text-destructive"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <Tag
      onClick={() => setEditing(true)}
      className={`cursor-pointer hover:text-ring transition-colors ${className ?? ""}`}
      title="Click to edit"
    >
      {value}
    </Tag>
  );
}

export function ProjectDetailClient(props: ProjectDetailPage) {
  return (
    <ToastProvider>
      <ProjectDetailClientInner {...props} />
    </ToastProvider>
  );
}

function ProjectDetailClientInner({
  project,
  projectRepos: initialRepos,
  projectCounts,
}: ProjectDetailPage) {
  const [repos, setRepos] = useLoadedState<ProjectRepoData[]>(initialRepos);
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { showToast } = useToast();
  const router = useRouter();
  const { sortPreference, setSortPreference } = useDashboardStore();
  const isArchived = project.isArchived;

  // DnD sensors with distance activation to allow clicks
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  // Add Repos picker state
  const [showAddRepos, setShowAddRepos] = useState(false);
  const [vaultRepos, setVaultRepos] = useState<{ id: string; name: string; fullName: string; language: string | null }[]>([]);
  const [vaultSearch, setVaultSearch] = useState("");
  const [vaultLoading, setVaultLoading] = useState(false);
  const [addingRepoId, setAddingRepoId] = useState<string | null>(null);
  const addReposRef = useRef<HTMLDivElement>(null);

  const existingRepoIds = new Set(repos.map((pr) => pr.repo.id));

  const dragSortedRepos = useMemo(
    () => [...repos].sort((a, b) => a.sortOrder - b.sortOrder),
    [repos]
  );

  const sortedRepos = useMemo(() => {
    if (sortPreference === "name-asc") {
      // Default sort: use drag-and-drop order
      return dragSortedRepos;
    }
    // Non-default sort: convert to card data, sort, map back to ProjectRepoData order
    const cardPairs = dragSortedRepos.map((pr) => ({ pr, card: projectRepoToCardData(pr) }));
    const sortedCards = sortRepos(cardPairs.map((p) => p.card), sortPreference);
    return sortedCards.map((card) => cardPairs.find((p) => p.card.id === card.id)!.pr);
  }, [dragSortedRepos, sortPreference]);

  const openAddRepos = useCallback(async () => {
    setShowAddRepos(true);
    setVaultSearch("");
    setVaultLoading(true);
    try {
      const res = await fetch("/api/repos?limit=9999");
      if (res.ok) {
        const data = await res.json();
        setVaultRepos(
          (data.repos || []).map((r: { id: string; name: string; fullName: string; language: string | null }) => ({
            id: r.id,
            name: r.name,
            fullName: r.fullName,
            language: r.language,
          }))
        );
      }
    } catch {
      // silent
    } finally {
      setVaultLoading(false);
    }
  }, []);

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen]);

  // Close add repos on outside click
  useEffect(() => {
    if (!showAddRepos) return;
    const handler = (e: MouseEvent) => {
      if (addReposRef.current && !addReposRef.current.contains(e.target as Node)) {
        setShowAddRepos(false);
        setAddingRepoId(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showAddRepos]);

  const filteredVaultRepos = vaultRepos.filter((r) => {
    if (!vaultSearch.trim()) return true;
    const q = vaultSearch.toLowerCase();
    return (
      r.name.toLowerCase().includes(q) ||
      r.fullName.toLowerCase().includes(q)
    );
  });

  const handleAddRepoToProject = useCallback(
    async (repoId: string, status: RepoStatus) => {
      try {
        const res = await fetch(`/api/projects/${project.id}/repos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ repoId, status } satisfies NewProjectRepos),
        });
        if (res.ok) {
          setShowAddRepos(false);
          window.dispatchEvent(new Event("projects-changed"));
          router.refresh();
        }
      } catch {
        showToast({ type: "warning", message: "Failed to add repo" });
      }
      setAddingRepoId(null);
    },
    [project.id, router, showToast]
  );

  const handleNameSave = useCallback(
    async (newName: string) => {
      setName(newName);
      await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName } satisfies ProjectChanges),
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
        body: JSON.stringify({ description: newDesc || null } satisfies ProjectChanges),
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
        body: JSON.stringify({ status: newStatus } satisfies ProjectRepoChanges),
      });
    },
    [setRepos, project.id]
  );

  const handleNotesSave = useCallback(
    (repoId: string, notes: string) => {
      setRepos((prev) =>
        prev.map((pr) =>
          pr.repo.id === repoId ? { ...pr, notes } : pr
        )
      );
      // API call happens in the notes editor component
    },
    [setRepos]
  );

  const handleRemove = useCallback(
    async (repoId: string, previousStatus: string) => {
      const removedRepo = repos.find((pr) => pr.repo.id === repoId);
      if (!removedRepo) return;

      // Optimistic removal
      setRepos((prev) => prev.filter((pr) => pr.repo.id !== repoId));

      // If viewing this repo, close the viewer
      if (selectedRepo?.id === repoId) {
        setSelectedRepo(null);
      }

      // Call API
      await fetch(`/api/projects/${project.id}/repos`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoId } satisfies ProjectRepoRemoval),
      });

      // Show undo toast
      showToast({
        type: "info",
        message: `Removed ${removedRepo.repo.fullName}`,
        action: {
          label: "Undo",
          onClick: async () => {
            // Re-add via API
            const res = await fetch(`/api/projects/${project.id}/repos`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                repoId,
                status: previousStatus,
              } satisfies NewProjectRepos),
            });
            // Another user's entry can be in here, but can't be added again by ID.
            if (!res.ok) {
              showToast({ type: "error", message: `Couldn't add ${removedRepo.repo.fullName} back` });
              return;
            }
            // Restore in local state
            setRepos((prev) => [...prev, removedRepo]);
          },
        },
      });
    },
    [repos, setRepos, project.id, showToast, selectedRepo]
  );

  const handleDeleteProject = useCallback(async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
      if (res.ok) {
        router.push("/projects");
      } else {
        showToast({ type: "error", message: "Failed to delete project" });
        setDeleting(false);
        setDeleteOpen(false);
      }
    } catch {
      showToast({ type: "error", message: "Failed to delete project" });
      setDeleting(false);
      setDeleteOpen(false);
    }
  }, [project.id, router, showToast]);

  const handleRepoClick = useCallback((cardData: RepoCardData) => {
    setSelectedRepo(cardData);
  }, []);

  const handleViewerClose = useCallback(() => {
    setSelectedRepo(null);
  }, []);

  // Drag-and-drop reorder handler
  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const oldIndex = sortedRepos.findIndex((r) => r.id === active.id);
      const newIndex = sortedRepos.findIndex((r) => r.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;

      const reordered = arrayMove(sortedRepos, oldIndex, newIndex);

      // Optimistic update: assign new sortOrder values
      const updated = reordered.map((r, i) => ({ ...r, sortOrder: i }));
      setRepos(updated);

      // Persist via API
      try {
        await fetch(`/api/projects/${project.id}/repos/reorder`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            repoIds: reordered.map((r) => r.repo.id),
          } satisfies ProjectRepoOrder),
        });
      } catch {
        // Revert on failure
        setRepos(sortedRepos);
        showToast({ type: "warning", message: "Failed to reorder repos" });
      }
    },
    [sortedRepos, setRepos, project.id, showToast]
  );

  const techRepos = repos.map((pr) => ({
    language: pr.repo.language,
    topics: pr.repo.topics,
  }));

  const repoGrid = (
    <DndContext
      id="project-detail-dnd"
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={sortedRepos.map((r) => r.id)}
        strategy={rectSortingStrategy}
      >
        <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
          {sortedRepos.map((pr) => {
            const cardData = projectRepoToCardData(pr);
            const status = pr.status as RepoStatus;
            const projectCount = projectCounts[pr.repo.id] ?? 0;

            return (
              <SortableRepoCard key={pr.id} id={pr.id}>
                <div className={`flex flex-col gap-0 rounded-xl border border-primary/30 hover:border-primary/60 hover:shadow-[var(--glow-muted)] transition-[border-color,box-shadow] duration-300 ${selectedRepo?.id === cardData.id ? "ring-2 ring-ring" : ""}`}>
                  {/* Project-specific metadata row above the card */}
                  <div className="flex items-center gap-2 px-3 py-2 bg-secondary rounded-t-xl">
                    {/* Status badge with dropdown */}
                    <ProjectStatusDropdown
                      status={status}
                      onChange={(s) => handleStatusChange(pr.repo.id, s)}
                      readOnly={isArchived}
                    />

                    {/* Multi-project badge */}
                    {projectCount > 0 && (
                      <span
                        className="px-2 py-0.5 rounded-full text-xs bg-ring/10 text-ring border border-ring/20 cursor-help"
                        title={`This repo is in ${projectCount} other project${projectCount > 1 ? "s" : ""}`}
                      >
                        In {projectCount + 1} projects
                      </span>
                    )}

                    {/* Remove button */}
                    {!isArchived && (
                      <button
                        onClick={() => handleRemove(pr.repo.id, pr.status)}
                        className="ml-auto p-1 rounded-md text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 transition-colors"
                        title="Remove from project"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Unified RepoCard */}
                  <RepoCard repo={cardData} onViewerOpen={handleRepoClick} className="block group relative overflow-hidden cursor-pointer" />

                  {/* Notes editor below the card */}
                  {!isArchived && (
                    <div className="px-3 py-2 bg-secondary border-t border-primary/10 rounded-b-xl">
                      <ProjectNotesEditor
                        notes={pr.notes ?? null}
                        onSave={async (notes) => {
                          handleNotesSave(pr.repo.id, notes);
                          await fetch(`/api/projects/${project.id}/repos/${pr.repo.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ notes } satisfies ProjectRepoChanges),
                          });
                        }}
                      />
                    </div>
                  )}
                  {isArchived && pr.notes && (
                    <div className="px-3 py-2 bg-secondary border-t border-primary/10 rounded-b-xl">
                      <p className="text-xs text-muted-foreground italic whitespace-pre-wrap">{pr.notes}</p>
                    </div>
                  )}
                </div>
              </SortableRepoCard>
            );
          })}
        </div>
      </SortableContext>
    </DndContext>
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Archive banner */}
      {isArchived && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-chart-4/10 border border-chart-4/20 text-sm text-chart-4">
          <Archive className="w-4 h-4 shrink-0" />
          This project is archived. It is read-only for reference.
        </div>
      )}

      {/* Back link */}
      <Link
        href="/projects"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-ring transition-colors w-fit"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Projects
      </Link>

      {/* Stats header */}
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          {isArchived ? (
            <h1 className="text-2xl font-semibold text-foreground tracking-tight">{name}</h1>
          ) : (
            <InlineEdit
              value={name}
              onSave={handleNameSave}
              tag="h1"
              className="text-2xl font-semibold text-foreground tracking-tight"
            />
          )}
          {isArchived && (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-chart-4/10 text-chart-4 border border-chart-4/20">
              Archived
            </span>
          )}

          {/* "..." menu */}
          <div className="relative ml-auto" ref={menuRef}>
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-foreground/10 transition-colors"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-[0_0_20px_rgba(0,0,0,0.5)] py-1 min-w-[160px] z-50">
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    setShowExport(true);
                  }}
                  className="flex items-center gap-2 w-full px-3 py-2 text-xs text-foreground hover:bg-foreground/10 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export
                </button>
                <button
                  onClick={async () => {
                    setMenuOpen(false);
                    await fetch(`/api/projects/${project.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ isArchived: !isArchived } satisfies ProjectChanges),
                    });
                    window.dispatchEvent(new Event("projects-changed"));
                    router.refresh();
                  }}
                  className="flex items-center gap-2 w-full px-3 py-2 text-xs text-foreground hover:bg-foreground/10 transition-colors"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {isArchived ? "Unarchive" : "Archive"}
                </button>
                <div className="border-t border-border my-1" />
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    setDeleteOpen(true);
                  }}
                  className="flex items-center gap-2 w-full px-3 py-2 text-xs text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Project
                </button>
              </div>
            )}
          </div>
        </div>
        {isArchived ? (
          <p className={`text-sm ${description ? "text-muted-foreground" : "text-muted-foreground italic"}`}>
            {description || "No description"}
          </p>
        ) : (
          <InlineEdit
            value={description || "Add a description..."}
            onSave={handleDescriptionSave}
            tag="p"
            className={`text-sm ${description ? "text-muted-foreground" : "text-muted-foreground italic"}`}
          />
        )}
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span>
            {repos.length} {repos.length === 1 ? "repo" : "repos"}
          </span>
          <span>Updated {new Date(project.updatedAt).toLocaleDateString()}</span>
          <div className="ml-auto">
            <SortDropdown value={sortPreference} onChange={setSortPreference} />
          </div>
        </div>
      </div>

      {/* Export dialog */}
      {showExport && (
        <ExportProjectDialog
          projectId={project.id}
          projectName={name}
          onClose={() => setShowExport(false)}
        />
      )}

      {/* Tech stack bar */}
      <TechStackBar repos={techRepos} />

      {/* Add repos picker */}
      {!isArchived && <div className="relative" ref={addReposRef}>
        <button
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ring/10 text-ring border border-ring/20 hover:bg-ring/20 transition-colors text-sm font-medium"
          onClick={openAddRepos}
        >
          <Plus className="w-4 h-4" />
          Add Repos
        </button>

        {showAddRepos && (
          <div className="absolute z-50 mt-2 left-0 w-80 bg-card border border-ring/30 rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] overflow-hidden">
            <div className="px-3 py-2 border-b border-ring/10">
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <input
                  type="text"
                  value={vaultSearch}
                  onChange={(e) => setVaultSearch(e.target.value)}
                  placeholder="Search your vault..."
                  className="w-full bg-background border border-ring/20 rounded-lg pl-8 pr-3 py-1.5 text-xs text-foreground placeholder-muted-foreground/50 outline-none focus:border-ring/50 transition-all"
                  ref={focusOnMount}
                />
              </div>
            </div>

            {vaultLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-4 h-4 text-ring animate-spin" />
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto">
                {filteredVaultRepos.length === 0 ? (
                  <div className="px-3 py-6 text-xs text-muted-foreground text-center">
                    {vaultSearch ? "No repos match your search" : "No repos in vault"}
                  </div>
                ) : (
                  filteredVaultRepos.map((r) => {
                    const isAlready = existingRepoIds.has(r.id);
                    const isPickingStatus = addingRepoId === r.id;

                    if (isPickingStatus) {
                      return (
                        <div key={r.id} className="px-3 py-2 border-b border-ring/5">
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5">
                            Set status for {r.name}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {(Object.entries(STATUS_CONFIG) as [RepoStatus, (typeof STATUS_CONFIG)[RepoStatus]][]).map(
                              ([status, config]) => (
                                <button
                                  key={status}
                                  onClick={() => handleAddRepoToProject(r.id, status)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium hover:opacity-80 transition-opacity"
                                  style={{
                                    border: `1px solid ${config.color}40`,
                                    backgroundColor: `${config.color}15`,
                                    color: config.color,
                                  }}
                                >
                                  <span>{config.emoji}</span>
                                  {config.label}
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={r.id}
                        disabled={isAlready}
                        onClick={() => setAddingRepoId(r.id)}
                        className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between transition-colors border-b border-ring/5 ${
                          isAlready
                            ? "text-muted-foreground/50 cursor-not-allowed"
                            : "text-foreground hover:bg-ring/10 cursor-pointer"
                        }`}
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="truncate text-xs font-medium">{r.fullName}</span>
                          {r.language && (
                            <span className="text-[10px] text-muted-foreground">{r.language}</span>
                          )}
                        </div>
                        {isAlready && (
                          <span className="text-[10px] text-muted-foreground/60 shrink-0 ml-2">
                            Already added
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </div>}

      {/* Repo card grid - reduce opacity when archived */}
      <div className={isArchived ? "opacity-80" : ""}>
      {repos.length > 0 ? (
        repoGrid
      ) : (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Package className="w-12 h-12 text-muted-foreground/40 mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-2">
            No repos yet
          </h3>
          <p className="text-sm text-muted-foreground max-w-md mb-4">
            Add repos from your vault to start building this project&apos;s
            knowledgebase
          </p>
          {!isArchived && (
            <button
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ring/10 text-ring border border-ring/20 hover:bg-ring/20 transition-colors text-sm font-medium"
              onClick={openAddRepos}
            >
              <Plus className="w-4 h-4" />
              Add Repos
            </button>
          )}
        </div>
      )}
      </div>

      {/* Slide-in GitHubViewerPane */}
      {selectedRepo && (
        <GitHubViewerPane
          repo={{ ...selectedRepo, id: selectedRepo.viewerId ?? selectedRepo.id }}
          onClose={handleViewerClose}
        />
      )}

      {/* Delete project confirmation */}
      <ConfirmDialog
        open={deleteOpen}
        onConfirm={handleDeleteProject}
        onCancel={() => setDeleteOpen(false)}
        title="Delete Project"
        description={`This will permanently delete "${name}" and remove all repo associations. The repos themselves will not be deleted. This action cannot be undone.`}
        confirmLabel="Delete Project"
        cancelLabel="Cancel"
        confirmLoading={deleting}
        confirmLoadingLabel="Deleting..."
        variant="red"
      />
    </div>
  );
}

/** Small status badge dropdown used in the project card metadata row */
function ProjectStatusDropdown({
  status,
  onChange,
  readOnly,
}: {
  status: RepoStatus;
  onChange: (s: RepoStatus) => void;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => !readOnly && setOpen(!open)} className={readOnly ? "cursor-default" : ""}>
        <ProjectStatusBadge status={status} />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 bg-card border border-border rounded-lg shadow-[0_0_20px_rgba(0,0,0,0.5)] py-1 min-w-[140px] z-50">
          {(Object.keys(STATUS_CONFIG) as RepoStatus[]).map((s) => (
            <button
              key={s}
              onClick={() => {
                onChange(s);
                setOpen(false);
              }}
              className={`flex items-center gap-2 w-full px-3 py-1.5 text-xs hover:bg-foreground/10 transition-colors ${
                s === status ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              <span>{STATUS_CONFIG[s].emoji}</span>
              {STATUS_CONFIG[s].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
