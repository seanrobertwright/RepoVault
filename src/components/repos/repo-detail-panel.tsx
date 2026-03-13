"use client";

import { useState, useCallback } from "react";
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
  source: string;
  lastActivityAt: string | null;
  latestRelease: string | null;
  latestReleaseAt: string | null;
  notes: string | null;
  tags: RepoTag[];
  collections: RepoCollection[];
}

interface RepoDetailPanelProps {
  repo: RepoDetailData;
  availableTags: RepoTag[];
  availableCollections: RepoCollection[];
}

export function RepoDetailPanel({ repo, availableTags, availableCollections }: RepoDetailPanelProps) {
  const [notes, setNotes] = useState(repo.notes ?? "");
  const [tags, setTags] = useState<RepoTag[]>(repo.tags);
  const [collections, setCollections] = useState<RepoCollection[]>(repo.collections);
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
        body: JSON.stringify({ tagId }),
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
  }, [availableTags, repo.id]);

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
  }, [repo.id, tags]);

  const handleCreateTag = useCallback(async (name: string, color: string) => {
    try {
      // 1. Create the new global tag
      const res = await fetch("/api/tags", {
        method: "POST",
        body: JSON.stringify({ name, color }),
      });
      
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create tag");
      }
      
      const tag = await res.json();
      
      // Optimsitic UI update for the repo
      setTags((prev) => [...prev, tag]);

      // 2. Add it to the repo
      const linkRes = await fetch(`/api/repos/${repo.id}/tags`, {
        method: "POST",
        body: JSON.stringify({ tagId: tag.id }),
      });

      if (!linkRes.ok) {
         throw new Error("Failed to link tag to repo");
      }

      window.location.reload();

    } catch (e: any) {
       console.error(e);
       alert(e.message || "Failed to create tag.");
    }
  }, [repo.id]);

  const handleAddCollection = useCallback(async (collectionId: string) => {
    const col = availableCollections.find((c) => c.id === collectionId);
    if (!col) return;
    
    // Optimsitic UI update
    setCollections((prev) => [...prev, col]);
    
    try {
      const res = await fetch(`/api/repos/${repo.id}/collections`, {
        method: "POST",
        body: JSON.stringify({ collectionId }),
      });
      if (!res.ok) {
        throw new Error("Failed to add collection");
      }
    } catch (e) {
      console.error(e);
      // Revert optimistic update
      setCollections((prev) => prev.filter((c) => c.id !== collectionId));
      alert("Failed to add collection.");
    }
  }, [availableCollections, repo.id]);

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
    } catch (e) {
       console.error(e);
       // Revert optimistic update
       setCollections((prev) => [...prev, colToRemove]);
       alert("Failed to remove collection.");
    }
  }, [repo.id, collections]);

  const handleCreateCollection = useCallback(async (name: string, color: string) => {
    try {
      // 1. Create the new global collection
      const res = await fetch("/api/collections", {
        method: "POST",
        body: JSON.stringify({ name, color }),
      });
      
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create collection");
      }
      
      const col = await res.json();
      
      // Optimsitic UI update for the repo
      setCollections((prev) => [...prev, col]);

      // 2. Add it to the repo
      const linkRes = await fetch(`/api/repos/${repo.id}/collections`, {
        method: "POST",
        body: JSON.stringify({ collectionId: col.id }),
      });

      if (!linkRes.ok) {
         throw new Error("Failed to link collection to repo");
      }

      window.location.reload();

    } catch (e: any) {
       console.error(e);
       alert(e.message || "Failed to create collection.");
    }
  }, [repo.id]);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1
            className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
            style={{ textShadow: "0 0 20px rgba(0, 240, 255, 0.3)" }}
          >
            {repo.name}
          </h1>
          <p className="text-sm text-[#8888aa] mt-1">{repo.fullName}</p>
        </div>
        <a
          href={repo.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] text-sm font-medium hover:bg-[#00f0ff]/20 hover:shadow-[0_0_15px_rgba(0,240,255,0.3)] transition-all shrink-0"
        >
          <ExternalLink className="w-4 h-4" />
          View on GitHub
        </a>
      </div>

      {/* Description */}
      {repo.description && (
        <p className="text-[#e0e0ff]/80 text-sm leading-relaxed">
          {repo.description}
        </p>
      )}

      {/* Archived badge */}
      {repo.isArchived && (
        <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#ff6e27]/10 border border-[#ff6e27]/30 text-[#ff6e27] text-sm w-fit">
          <Archive className="w-4 h-4" />
          This repository is archived
        </div>
      )}

      {/* Stats cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard
          icon={<Star className="w-4 h-4" />}
          label="Stars"
          value={repo.stargazersCount.toLocaleString()}
          color="#ff2d95"
        />
        <StatCard
          icon={<GitFork className="w-4 h-4" />}
          label="Forks"
          value={repo.forksCount.toLocaleString()}
          color="#b44dff"
        />
        <StatCard
          icon={<AlertCircle className="w-4 h-4" />}
          label="Issues"
          value={repo.openIssuesCount.toLocaleString()}
          color="#ff6e27"
        />
        <StatCard
          icon={<Clock className="w-4 h-4" />}
          label="Last Activity"
          value={
            repo.lastActivityAt
              ? new Date(repo.lastActivityAt).toLocaleDateString()
              : "N/A"
          }
          color="#00f0ff"
        />
      </div>

      {/* Release info */}
      {repo.latestRelease && (
        <div className="bg-[#16162a] border border-[#39ff14]/20 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <Package className="w-4 h-4 text-[#39ff14]" />
            <span className="text-sm font-semibold text-[#39ff14]">
              Latest Release
            </span>
          </div>
          <p className="text-[#e0e0ff] font-mono text-sm">
            {repo.latestRelease}
          </p>
          {repo.latestReleaseAt && (
            <p className="text-xs text-[#8888aa] mt-1">
              Released{" "}
              {new Date(repo.latestReleaseAt).toLocaleDateString()}
            </p>
          )}
        </div>
      )}

      {/* Language + Source */}
      <div className="flex flex-wrap gap-3">
        {repo.language && (
          <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-[#16162a] border border-[#ff2d95]/20 text-[#e0e0ff]">
            <span className="w-2 h-2 rounded-full bg-[#00f0ff]" />
            {repo.language}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-[#16162a] border border-[#ff2d95]/20 text-[#8888aa]">
          Source: <span className="text-[#e0e0ff] capitalize">{repo.source}</span>
        </span>
        {repo.homepage && (
          <a
            href={repo.homepage}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-[#16162a] border border-[#00f0ff]/20 text-[#00f0ff] hover:bg-[#00f0ff]/10 transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            Homepage
          </a>
        )}
      </div>

      {/* Tags section */}
      <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-[#e0e0ff] mb-3">Tags</h2>
        <TagManager
          tags={tags}
          availableTags={availableTags}
          onAdd={handleAddTag}
          onRemove={handleRemoveTag}
          onCreate={handleCreateTag}
        />
      </div>

      {/* Collections section */}
      <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#e0e0ff] mb-3">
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
      <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#e0e0ff]">Notes</h2>
          <button
            onClick={handleSaveNotes}
            disabled={saving}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] hover:bg-[#00f0ff]/20 transition-all disabled:opacity-50"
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
          className="w-full bg-[#0a0a14] border border-[#ff2d95]/20 rounded-lg px-4 py-3 text-sm text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#00f0ff]/50 focus:shadow-[0_0_12px_rgba(0,240,255,0.15)] transition-all resize-none font-mono"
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
      className="bg-[#16162a] border rounded-xl p-3 transition-all"
      style={{ borderColor: `${color}20` }}
    >
      <div className="flex items-center gap-2 mb-1" style={{ color }}>
        {icon}
        <span className="text-[10px] uppercase tracking-wider text-[#8888aa]">
          {label}
        </span>
      </div>
      <p className="text-lg font-bold text-[#e0e0ff]">{value}</p>
    </div>
  );
}
