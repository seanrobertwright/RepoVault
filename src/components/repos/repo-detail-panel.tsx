"use client";

import { useState, useCallback } from "react";
import { useRouter } from "@/shell/navigation";
import {
  Star,
  GitFork,
  ExternalLink,
  AlertCircle,
  Package,
  Clock,
  Archive,
  Save,
} from "lucide-react";
import { TagManager } from "@/components/tags/tag-manager";
import { CollectionManager } from "@/components/collections/collection-manager";
import { SyncForkButton } from "@/components/github-viewer/sync-fork-button";
import { useLoadedState } from "@/hooks/use-loaded-state";
import type {
  Collection,
  ErrorBody,
  NewCollection,
  NewRepoCollection,
  NewRepoTag,
  NewTag,
  Tag,
} from "@/generated/api-types";
import { errorMessage } from "@/lib/errors";

interface RepoTag {
  id: string;
  name: string;
  color: string;
}

interface RepoCollection {
  id: string;
  name: string;
  color: string;
}

interface RepoDetailData {
  id: string;
  name: string;
  owner: string;
  fullName: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  openIssuesCount: number;
  isArchived: boolean;
  isFork: boolean;
  parentFullName: string | null;
  behindBy: number | null;
  source: string;
  lastActivityAt: string | null;
  latestRelease: string | null;
  latestReleaseAt: string | null;
  notes: string | null;
  tags: RepoTag[];
  collections: RepoCollection[];
}

export interface RepoDetailPanelProps {
  repo: RepoDetailData;
  availableTags: RepoTag[];
  availableCollections: RepoCollection[];
}

export function RepoDetailPanel({ repo, availableTags, availableCollections }: RepoDetailPanelProps) {
  const router = useRouter();
  const [notes, setNotes] = useState(repo.notes ?? "");
  const [tags, setTags] = useLoadedState<RepoTag[]>(repo.tags);
  const [collections, setCollections] = useLoadedState<RepoCollection[]>(repo.collections);
  const [saving, setSaving] = useState(false);

  const handleSaveNotes = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/repos/${repo.id}/notes`, {
        method: "PATCH",
        body: JSON.stringify({ notes }),
      });
      if (!res.ok) {
        throw new Error("Failed to save notes");
      }
    } catch (error) {
       console.error(error);
       alert("Failed to save notes");
    } finally {
      setSaving(false);
    }
  }, [repo.id, notes]);

  const handleAddTag = useCallback(async (tagId: string) => {
    const tag = availableTags.find((t) => t.id === tagId);
    if (!tag) return;
    
    // Optimsitic UI update
    setTags((prev) => [...prev, tag]);
    
    try {
      const res = await fetch(`/api/repos/${repo.id}/tags`, {
        method: "POST",
        body: JSON.stringify({ tagId } satisfies NewRepoTag),
      });
      if (!res.ok) {
        throw new Error("Failed to add tag");
      }
    } catch (e) {
      console.error(e);
      // Revert optimistic update
      setTags((prev) => prev.filter((t) => t.id !== tagId));
      alert("Failed to add tag.");
    }
  }, [availableTags, repo.id, setTags]);

  const handleRemoveTag = useCallback(async (tagId: string) => {
    // Find the tag we are removing so we can restore it on error
    const tagToRemove = tags.find(t => t.id === tagId);
    if (!tagToRemove) return;

    // Optimistic UI update
    setTags((prev) => prev.filter((t) => t.id !== tagId));

    try {
       const res = await fetch(`/api/repos/${repo.id}/tags?tagId=${tagId}`, {
         method: "DELETE"
       });
       if (!res.ok) {
         throw new Error("Failed to remove tag");
       }
    } catch (e) {
       console.error(e);
       // Revert optimistic update
       setTags((prev) => [...prev, tagToRemove]);
       alert("Failed to remove tag.");
    }
  }, [repo.id, setTags, tags]);

  const handleCreateTag = useCallback(async (name: string, color: string) => {
    try {
      // 1. Create the new global tag
      const res = await fetch("/api/tags", {
        method: "POST",
        body: JSON.stringify({ name, color } satisfies NewTag),
      });
      
      if (!res.ok) {
        const data: Partial<ErrorBody> = await res.json();
        throw new Error(data.error || "Failed to create tag");
      }
      
      const tag: Tag = await res.json();
      
      // Optimsitic UI update for the repo
      setTags((prev) => [...prev, tag]);

      // 2. Add it to the repo
      const linkRes = await fetch(`/api/repos/${repo.id}/tags`, {
        method: "POST",
        body: JSON.stringify({ tagId: tag.id } satisfies NewRepoTag),
      });

      if (!linkRes.ok) {
         throw new Error("Failed to link tag to repo");
      }

      router.refresh();

    } catch (e) {
       console.error(e);
       alert(errorMessage(e, "Failed to create tag."));
    }
  }, [repo.id, router, setTags]);

  const handleAddCollection = useCallback(async (collectionId: string) => {
    const col = availableCollections.find((c) => c.id === collectionId);
    if (!col) return;
    
    // Optimsitic UI update
    setCollections((prev) => [...prev, col]);
    
    try {
      const res = await fetch(`/api/repos/${repo.id}/collections`, {
        method: "POST",
        body: JSON.stringify({ collectionId } satisfies NewRepoCollection),
      });
      if (!res.ok) {
        throw new Error("Failed to add collection");
      }
      window.dispatchEvent(new Event("collections-changed"));
    } catch (e) {
      console.error(e);
      // Revert optimistic update
      setCollections((prev) => prev.filter((c) => c.id !== collectionId));
      alert("Failed to add collection.");
    }
  }, [availableCollections, repo.id, setCollections]);

  const handleRemoveCollection = useCallback(async (collectionId: string) => {
    // Find the collection we are removing so we can restore it on error
    const colToRemove = collections.find(c => c.id === collectionId);
    if (!colToRemove) return;

    // Optimistic UI update
    setCollections((prev) => prev.filter((c) => c.id !== collectionId));

    try {
       const res = await fetch(`/api/repos/${repo.id}/collections?collectionId=${collectionId}`, {
         method: "DELETE"
       });
       if (!res.ok) {
         throw new Error("Failed to remove collection");
       }
       window.dispatchEvent(new Event("collections-changed"));
    } catch (e) {
       console.error(e);
       // Revert optimistic update
       setCollections((prev) => [...prev, colToRemove]);
       alert("Failed to remove collection.");
    }
  }, [repo.id, collections, setCollections]);

  const handleCreateCollection = useCallback(async (name: string, color: string) => {
    try {
      // 1. Create the new global collection
      const res = await fetch("/api/collections", {
        method: "POST",
        body: JSON.stringify({ name, color } satisfies NewCollection),
      });
      
      if (!res.ok) {
        const data: Partial<ErrorBody> = await res.json();
        throw new Error(data.error || "Failed to create collection");
      }
      
      const col: Collection = await res.json();
      
      // Optimsitic UI update for the repo
      setCollections((prev) => [...prev, col]);

      // 2. Add it to the repo
      const linkRes = await fetch(`/api/repos/${repo.id}/collections`, {
        method: "POST",
        body: JSON.stringify({ collectionId: col.id } satisfies NewRepoCollection),
      });

      if (!linkRes.ok) {
         throw new Error("Failed to link collection to repo");
      }

      window.dispatchEvent(new Event("collections-changed"));
      router.refresh();

    } catch (e) {
       console.error(e);
       alert(errorMessage(e, "Failed to create collection."));
    }
  }, [repo.id, router, setCollections]);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1
            className="text-3xl font-bold text-foreground tracking-tight"
            style={{ textShadow: "var(--glow-muted)" }}
          >
            {repo.name}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{repo.fullName}</p>
        </div>
        <a
          href={repo.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 border border-primary/30 text-primary text-sm font-medium hover:bg-primary/20 hover:shadow-[var(--glow-muted)] transition-all shrink-0"
        >
          <ExternalLink className="w-4 h-4" />
          View on GitHub
        </a>
      </div>

      {/* Description */}
      {repo.description && (
        <p className="text-foreground/80 text-sm leading-relaxed">
          {repo.description}
        </p>
      )}

      {/* Archived badge */}
      {repo.isArchived && (
        <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm w-fit">
          <Archive className="w-4 h-4" />
          This repository is archived
        </div>
      )}

      {/* Sync Fork */}
      {repo.isFork && repo.parentFullName && repo.behindBy != null && repo.behindBy > 0 && (
        <div className="bg-card border border-primary/20 rounded-xl p-4">
          <SyncForkButton
            owner={repo.owner}
            repo={repo.name}
            behindBy={repo.behindBy}
            parentFullName={repo.parentFullName}
          />
        </div>
      )}

      {/* Stats cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard
          icon={<Star className="w-4 h-4" />}
          label="Stars"
          value={repo.stargazersCount.toLocaleString()}
          color="var(--destructive)"
        />
        <StatCard
          icon={<GitFork className="w-4 h-4" />}
          label="Forks"
          value={repo.forksCount.toLocaleString()}
          color="var(--ring)"
        />
        <StatCard
          icon={<AlertCircle className="w-4 h-4" />}
          label="Issues"
          value={repo.openIssuesCount.toLocaleString()}
          color="var(--chart-1)"
        />
        <StatCard
          icon={<Clock className="w-4 h-4" />}
          label="Last Activity"
          value={
            repo.lastActivityAt
              ? new Date(repo.lastActivityAt).toLocaleDateString()
              : "N/A"
          }
          color="var(--primary)"
        />
      </div>

      {/* Release info */}
      {repo.latestRelease && (
        <div className="bg-card border border-chart-5/20 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <Package className="w-4 h-4 text-chart-5" />
            <span className="text-sm font-semibold text-chart-5">
              Latest Release
            </span>
          </div>
          <p className="text-foreground font-mono text-sm">
            {repo.latestRelease}
          </p>
          {repo.latestReleaseAt && (
            <p className="text-xs text-muted-foreground mt-1">
              Released{" "}
              {new Date(repo.latestReleaseAt).toLocaleDateString()}
            </p>
          )}
        </div>
      )}

      {/* Language + Source */}
      <div className="flex flex-wrap gap-3">
        {repo.language && (
          <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-card border border-destructive/20 text-foreground">
            <span className="w-2 h-2 rounded-full bg-primary" />
            {repo.language}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-card border border-destructive/20 text-muted-foreground">
          Source: <span className="text-foreground capitalize">{repo.source}</span>
        </span>
        {repo.homepage && (
          <a
            href={repo.homepage}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-card border border-primary/20 text-primary hover:bg-primary/10 transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            Homepage
          </a>
        )}
      </div>

      {/* Tags section */}
      <div className="bg-card border border-destructive/20 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-foreground mb-3">Tags</h2>
        <TagManager
          tags={tags}
          availableTags={availableTags}
          onAdd={handleAddTag}
          onRemove={handleRemoveTag}
          onCreate={handleCreateTag}
        />
      </div>

      {/* Collections section */}
      <div className="bg-card border border-destructive/20 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-foreground mb-3">
            Collections
          </h2>
          <CollectionManager
            collections={collections}
            availableCollections={availableCollections}
            onAdd={handleAddCollection}
            onRemove={handleRemoveCollection}
            onCreate={handleCreateCollection}
          />
      </div>

      {/* Notes editor */}
      <div className="bg-card border border-destructive/20 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-foreground">Notes</h2>
          <button
            onClick={handleSaveNotes}
            disabled={saving}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-all disabled:opacity-50"
          >
            <Save className="w-3 h-3" />
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Add personal notes about this repository..."
          rows={5}
          className="w-full bg-background border border-destructive/20 rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/50 focus:shadow-[var(--glow-muted)] transition-all resize-none font-mono"
        />
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div
      className="bg-card border rounded-xl p-3 transition-all"
      style={{ borderColor: `${color}20` }}
    >
      <div className="flex items-center gap-2 mb-1" style={{ color }}>
        {icon}
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
      </div>
      <p className="text-lg font-bold text-foreground">{value}</p>
    </div>
  );
}
