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

interface RepoTag {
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
  collections: { id: string; name: string; color: string }[];
}

interface RepoDetailPanelProps {
  repo: RepoDetailData;
  availableTags: RepoTag[];
}

export function RepoDetailPanel({ repo, availableTags }: RepoDetailPanelProps) {
  const [notes, setNotes] = useState(repo.notes ?? "");
  const [tags, setTags] = useState<RepoTag[]>(repo.tags);
  const [saving, setSaving] = useState(false);

  const handleSaveNotes = useCallback(async () => {
    setSaving(true);
    try {
      // TODO: call API to save notes
      // await fetch(`/api/repos/${repo.id}`, {
      //   method: "PATCH",
      //   body: JSON.stringify({ notes }),
      // });
      // For now, simulate a save
      await new Promise((resolve) => setTimeout(resolve, 400));
    } finally {
      setSaving(false);
    }
  }, [notes]);

  const handleAddTag = useCallback((tagId: string) => {
    const tag = availableTags.find((t) => t.id === tagId);
    if (tag) {
      setTags((prev) => [...prev, tag]);
      // TODO: POST /api/repos/${repo.id}/tags
    }
  }, [availableTags]);

  const handleRemoveTag = useCallback((tagId: string) => {
    setTags((prev) => prev.filter((t) => t.id !== tagId));
    // TODO: DELETE /api/repos/${repo.id}/tags
  }, []);

  const handleCreateTag = useCallback((name: string, color: string) => {
    const newTag: RepoTag = {
      id: `t-${Date.now()}`,
      name,
      color,
    };
    setTags((prev) => [...prev, newTag]);
    // TODO: POST /api/tags then POST /api/repos/${repo.id}/tags
  }, []);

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
      {repo.collections.length > 0 && (
        <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#e0e0ff] mb-3">
            Collections
          </h2>
          <div className="flex flex-wrap gap-2">
            {repo.collections.map((col) => (
              <span
                key={col.id}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border"
                style={{
                  borderColor: `${col.color}40`,
                  color: col.color,
                  backgroundColor: `${col.color}10`,
                }}
              >
                {col.name}
              </span>
            ))}
          </div>
        </div>
      )}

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
