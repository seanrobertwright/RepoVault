"use client";

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { Link } from "@/shell/link";
import { useRouter } from "@/shell/navigation";
import { ArrowLeft, FolderOpen, Plus, X, Search, Loader2, MoreHorizontal, Trash2 } from "lucide-react";
import { RepoCard, type RepoCardData } from "@/components/dashboard/repo-card";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import { TechStackBar } from "@/components/projects/tech-stack-bar";
import { SortDropdown } from "@/components/dashboard/sort-dropdown";
import { useLoadedState } from "@/hooks/use-loaded-state";
import { sortRepos } from "@/lib/sort-repos";
import { useDashboardStore } from "@/stores/dashboard-store";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { focusOnMount } from "@/lib/a11y";

interface CollectionInfo {
  name: string;
  description: string | null;
  color: string;
  icon: string | null;
  repoCount: number;
  updatedAt: string;
}

interface CollectionRepoData extends RepoCardData {
  topics?: string | null;
}

/** The props of a collection's page, which `GET /api/pages/collections/[id]` returns. */
export interface CollectionDetailPageData {
  collectionId: string;
  collection: CollectionInfo;
  repos: CollectionRepoData[];
}

// --- Inline Edit ---

function InlineEdit({
  value,
  placeholder,
  onSave,
  className,
  tag: Tag = "span",
}: {
  value: string;
  placeholder?: string;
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
    );
  }

  return (
    <Tag
      onClick={() => setEditing(true)}
      className={`cursor-pointer hover:text-ring transition-colors ${className ?? ""}`}
      title="Click to edit"
    >
      {value || placeholder}
    </Tag>
  );
}

// --- Main Export ---

export function CollectionDetailClient(props: CollectionDetailPageData) {
  return (
    <ToastProvider>
      <CollectionDetailClientInner {...props} />
    </ToastProvider>
  );
}

function CollectionDetailClientInner({
  collectionId,
  collection,
  repos: initialRepos,
}: CollectionDetailPageData) {
  const [repos, setRepos] = useLoadedState<CollectionRepoData[]>(initialRepos);
  const [name, setName] = useState(collection.name);
  const [description, setDescription] = useState(collection.description ?? "");
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { showToast } = useToast();
  const { sortPreference, setSortPreference } = useDashboardStore();
  const router = useRouter();

  // Add Repos picker state
  const [showAddRepos, setShowAddRepos] = useState(false);
  const [vaultRepos, setVaultRepos] = useState<{ id: string; name: string; fullName: string; language: string | null }[]>([]);
  const [vaultSearch, setVaultSearch] = useState("");
  const [vaultLoading, setVaultLoading] = useState(false);
  const addReposRef = useRef<HTMLDivElement>(null);

  const existingRepoIds = new Set(repos.map((r) => r.id));

  const sortedRepos = useMemo(() => {
    return sortRepos(repos, sortPreference);
  }, [repos, sortPreference]);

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
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showAddRepos]);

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

  const filteredVaultRepos = vaultRepos.filter((r) => {
    if (!vaultSearch.trim()) return true;
    const q = vaultSearch.toLowerCase();
    return r.name.toLowerCase().includes(q) || r.fullName.toLowerCase().includes(q);
  });

  const handleAddRepo = useCallback(
    async (repoId: string) => {
      try {
        const res = await fetch(`/api/collections/${collectionId}/repos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ repoId }),
        });
        if (res.ok) {
          setShowAddRepos(false);
          window.dispatchEvent(new Event("collections-changed"));
          router.refresh();
        }
      } catch {
        showToast({ type: "warning", message: "Failed to add repo" });
      }
    },
    [collectionId, router, showToast]
  );

  const handleRemoveRepo = useCallback(
    async (repoId: string) => {
      const removedRepo = repos.find((r) => r.id === repoId);
      if (!removedRepo) return;

      // Optimistic removal
      setRepos((prev) => prev.filter((r) => r.id !== repoId));

      if (selectedRepo?.id === repoId) {
        setSelectedRepo(null);
      }

      await fetch(`/api/collections/${collectionId}/repos?repoId=${repoId}`, {
        method: "DELETE",
      });

      showToast({
        type: "info",
        message: `Removed ${removedRepo.fullName}`,
        action: {
          label: "Undo",
          onClick: async () => {
            const res = await fetch(`/api/collections/${collectionId}/repos`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ repoId }),
            });
            // Another user's entry can be in here, but can't be added again.
            if (!res.ok) {
              showToast({ type: "error", message: `Couldn't add ${removedRepo.fullName} back` });
              return;
            }
            setRepos((prev) => [...prev, removedRepo]);
          },
        },
      });
    },
    [repos, setRepos, collectionId, showToast, selectedRepo]
  );

  const handleNameSave = useCallback(
    async (newName: string) => {
      setName(newName);
      await fetch(`/api/collections/${collectionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName }),
      });
    },
    [collectionId]
  );

  const handleDescriptionSave = useCallback(
    async (newDesc: string) => {
      setDescription(newDesc);
      await fetch(`/api/collections/${collectionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: newDesc || null }),
      });
    },
    [collectionId]
  );

  const handleDeleteCollection = useCallback(async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/collections/${collectionId}`, { method: "DELETE" });
      if (res.ok) {
        router.push("/collections");
      } else {
        showToast({ type: "error", message: "Failed to delete collection" });
        setDeleting(false);
        setDeleteOpen(false);
      }
    } catch {
      showToast({ type: "error", message: "Failed to delete collection" });
      setDeleting(false);
      setDeleteOpen(false);
    }
  }, [collectionId, router, showToast]);

  const handleRepoClick = useCallback((cardData: RepoCardData) => {
    setSelectedRepo(cardData);
  }, []);

  const handleViewerClose = useCallback(() => {
    setSelectedRepo(null);
  }, []);

  const techRepos = repos.map((r) => ({
    language: r.language,
    topics: r.topics ?? null,
  }));

  return (
    <div className="flex flex-col gap-6">
      {/* Back link */}
      <Link
        href="/collections"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-ring transition-colors w-fit"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Collections
      </Link>

      {/* Header */}
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          {/* Icon */}
          <div
            className="flex items-center justify-center w-12 h-12 rounded-xl shrink-0"
            style={{ backgroundColor: `${collection.color}20` }}
          >
            {collection.icon ? (
              <span className="text-2xl">{collection.icon}</span>
            ) : (
              <FolderOpen
                className="w-6 h-6"
                style={{
                  color: collection.color,
                  filter: `drop-shadow(0 0 6px ${collection.color}80)`,
                }}
              />
            )}
          </div>

          <InlineEdit
            value={name}
            onSave={handleNameSave}
            tag="h1"
            className="text-2xl font-semibold text-foreground tracking-tight"
          />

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
                    setDeleteOpen(true);
                  }}
                  className="flex items-center gap-2 w-full px-3 py-2 text-xs text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Collection
                </button>
              </div>
            )}
          </div>
        </div>

        <InlineEdit
          value={description || "Add a description..."}
          onSave={handleDescriptionSave}
          tag="p"
          className={`text-sm ${description ? "text-muted-foreground" : "text-muted-foreground italic"}`}
        />

        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span>
            {repos.length} {repos.length === 1 ? "repo" : "repos"}
          </span>
          <span>Updated {new Date(collection.updatedAt).toLocaleDateString()}</span>
          <div className="ml-auto">
            <SortDropdown value={sortPreference} onChange={setSortPreference} />
          </div>
        </div>
      </div>

      {/* Tech stack bar */}
      <TechStackBar repos={techRepos} />

      {/* Add repos picker */}
      <div className="relative" ref={addReposRef}>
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
                    return (
                      <button
                        key={r.id}
                        disabled={isAlready}
                        onClick={() => handleAddRepo(r.id)}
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
      </div>

      {/* Repo card grid */}
      {repos.length > 0 ? (
        <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
          {sortedRepos.map((repo) => (
            <div key={repo.id} className="flex flex-col rounded-xl border border-primary/30 hover:border-primary/60 hover:shadow-[var(--glow-muted)] transition-[border-color,box-shadow] duration-300">
              {/* Remove button row */}
              <div className="flex items-center justify-end px-3 py-1.5 bg-secondary rounded-t-xl">
                <button
                  onClick={() => handleRemoveRepo(repo.id)}
                  className="p-1 rounded-md text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 transition-colors"
                  title="Remove from collection"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <RepoCard
                repo={repo}
                onViewerOpen={handleRepoClick}
                className={`block group relative overflow-hidden cursor-pointer ${selectedRepo?.id === repo.id ? "ring-2 ring-ring" : ""}`}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <FolderOpen className="w-12 h-12 text-muted-foreground/40 mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-2">No repos yet</h3>
          <p className="text-sm text-muted-foreground max-w-md mb-4">
            Add repos from your vault to start building this collection
          </p>
          <button
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ring/10 text-ring border border-ring/20 hover:bg-ring/20 transition-colors text-sm font-medium"
            onClick={openAddRepos}
          >
            <Plus className="w-4 h-4" />
            Add Repos
          </button>
        </div>
      )}

      {/* Slide-in GitHubViewerPane */}
      {selectedRepo && (
        <GitHubViewerPane
          repo={{ ...selectedRepo, id: selectedRepo.viewerId ?? selectedRepo.id }}
          onClose={handleViewerClose}
        />
      )}

      {/* Delete collection confirmation */}
      <ConfirmDialog
        open={deleteOpen}
        onConfirm={handleDeleteCollection}
        onCancel={() => setDeleteOpen(false)}
        title="Delete Collection"
        description={`This will permanently delete "${name}" and remove all repo associations. The repos themselves will not be deleted. This action cannot be undone.`}
        confirmLabel="Delete Collection"
        cancelLabel="Cancel"
        confirmLoading={deleting}
        confirmLoadingLabel="Deleting..."
        variant="red"
      />
    </div>
  );
}
