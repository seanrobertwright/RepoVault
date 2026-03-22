"use client";

import { useState } from "react";
import {
  Star,
  GitFork,
  ExternalLink,
  BookmarkPlus,
  Check,
  ChevronDown,
  Sparkles,
  Loader2,
} from "lucide-react";
import { AddToProjectButton } from "@/components/projects/add-to-project-button";

interface RepoSuggestion {
  repo: {
    githubId: number;
    fullName: string;
    name: string;
    owner: string;
    description: string | null;
    url: string;
    language: string | null;
    stargazersCount: number;
    forksCount: number;
  };
  why: string;
  relevanceScore: number;
  relevantFeatures: string[];
}

interface Collection {
  id: string;
  name: string;
  color: string;
}

export function RepoSuggestionCard({
  suggestion,
  isInCollection = false,
}: {
  suggestion: RepoSuggestion;
  isInCollection?: boolean;
}) {
  const { repo, why, relevanceScore, relevantFeatures } = suggestion;
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [starred, setStarred] = useState(false);
  const [starCount, setStarCount] = useState(repo.stargazersCount);
  const [showCollections, setShowCollections] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loadingCollections, setLoadingCollections] = useState(false);

  async function fetchCollections() {
    if (collections.length > 0) return;
    setLoadingCollections(true);
    try {
      const res = await fetch("/api/collections");
      if (res.ok) {
        const data = await res.json();
        setCollections(data);
      }
    } catch (err) {
      console.error("Failed to fetch collections:", err);
    } finally {
      setLoadingCollections(false);
    }
  }

  async function saveRepo(collectionId?: string) {
    setSaving(true);
    try {
      const res = await fetch("/api/chat/save-repo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...repo,
          collectionId,
        }),
      });
      if (res.ok) {
        setSaved(true);
        setShowCollections(false);
      }
    } catch (err) {
      console.error("Failed to save repo:", err);
    } finally {
      setSaving(false);
    }
  }

  async function handleStar() {
    const wasStarred = starred;
    const prevCount = starCount;
    setStarred(!wasStarred);
    setStarCount(wasStarred ? prevCount - 1 : prevCount + 1);
    try {
      const res = await fetch(`/api/github/star`, {
        method: wasStarred ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: repo.fullName }),
      });
      if (!res.ok) {
        setStarred(wasStarred);
        setStarCount(prevCount);
      }
    } catch {
      setStarred(wasStarred);
      setStarCount(prevCount);
    }
  }

  // Score color
  const scoreColor =
    relevanceScore >= 8
      ? "#39ff14"
      : relevanceScore >= 5
      ? "#00f0ff"
      : "#ff6e27";

  // Language dot color map
  const langColors: Record<string, string> = {
    typescript: "#3178c6",
    javascript: "#f1e05a",
    python: "#3572a5",
    rust: "#dea584",
    go: "#00add8",
    java: "#b07219",
    "c++": "#f34b7d",
    c: "#555555",
    ruby: "#701516",
    php: "#4f5d95",
    swift: "#f05138",
    kotlin: "#a97bff",
    dart: "#00b4ab",
  };

  const langDotColor = repo.language
    ? langColors[repo.language.toLowerCase()] || "#00f0ff"
    : "#8888aa";

  return (
    <div className="rounded-xl bg-[#16162a] border border-[#39ff14]/20 hover:border-[#39ff14]/40 transition-all group shadow-[0_2px_15px_rgba(0,0,0,0.3)]">
      {/* Why Section */}
      <div className="bg-[#39ff14]/5 px-4 py-3 border-b border-[#39ff14]/10 flex gap-3 rounded-t-xl">
        <Sparkles
          className="w-4 h-4 text-[#39ff14] shrink-0 mt-0.5"
          style={{ filter: "drop-shadow(0 0 6px rgba(57,255,20,0.6))" }}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-bold text-[#39ff14] uppercase tracking-wider">
              Why This Repo
            </span>
            <span
              className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
              style={{
                color: scoreColor,
                backgroundColor: `${scoreColor}15`,
                border: `1px solid ${scoreColor}30`,
              }}
            >
              {relevanceScore}/10
            </span>
          </div>
          <p className="text-[#e0e0ff] text-xs leading-relaxed">{why}</p>
          {relevantFeatures.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {relevantFeatures.map((feature, i) => (
                <span
                  key={i}
                  className="text-[10px] px-2 py-0.5 rounded-full bg-[#39ff14]/10 text-[#39ff14]/80 border border-[#39ff14]/15"
                >
                  {feature}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Repo Info */}
      <div className="px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <a
              href={repo.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 group/link"
            >
              <span className="font-bold text-sm text-[#e0e0ff] group-hover/link:text-[#00f0ff] transition-colors truncate">
                {repo.fullName}
              </span>
              <ExternalLink className="w-3 h-3 text-[#8888aa] group-hover/link:text-[#00f0ff] opacity-0 group-hover/link:opacity-100 transition-all shrink-0" />
            </a>
            {repo.description && (
              <p className="text-[#8888aa] text-xs mt-1 line-clamp-1">
                {repo.description}
              </p>
            )}
            <div className="flex items-center gap-3 mt-2 text-xs text-[#8888aa]">
              {repo.language && (
                <span className="flex items-center gap-1">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: langDotColor }}
                  />
                  {repo.language}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Star className="w-3 h-3 text-yellow-500" />
                {starCount.toLocaleString()}
              </span>
              <span className="flex items-center gap-1">
                <GitFork className="w-3 h-3" />
                {repo.forksCount.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Collection Status Badge */}
          {isInCollection ? (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#b44dff]/10 text-[#b44dff] border border-[#b44dff]/20 font-bold uppercase tracking-wider whitespace-nowrap shrink-0">
              In Your Collection
            </span>
          ) : (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#00f0ff]/10 text-[#00f0ff] border border-[#00f0ff]/20 font-bold uppercase tracking-wider whitespace-nowrap shrink-0">
              Discover on GitHub
            </span>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="px-4 py-2.5 border-t border-[#39ff14]/10 flex items-center gap-2">
        {/* Star Button */}
        <button
          onClick={(e) => { e.stopPropagation(); handleStar(); }}
          className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${starred ? "bg-[#f0c000]/20 text-[#f0c000] border-[#f0c000]/40 shadow-[0_0_8px_rgba(240,192,0,0.3)]" : "bg-[#f0c000]/10 text-[#f0c000] border-[#f0c000]/20 hover:bg-[#f0c000]/20"}`}
        >
          <Star className="w-3.5 h-3.5" fill={starred ? "currentColor" : "none"} />
          {starred ? "Starred" : "Star"}
        </button>

        {/* Compare Link */}
        <a
          href={`/compare?add=${encodeURIComponent(repo.fullName)}`}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#8888aa]/10 text-[#8888aa] border border-[#8888aa]/20 hover:bg-[#8888aa]/20 transition-colors"
        >
          <GitFork className="w-3.5 h-3.5" />
          Compare
        </a>

        {/* Add to Project */}
        <AddToProjectButton
          repoId={`github:${repo.fullName}`}
          repoFullName={repo.fullName}
          variant="icon"
        />

        {/* Save Button (pushed right) */}
        <div className="relative shrink-0 ml-auto">
          {saved ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#39ff14]/10 border border-[#39ff14]/30 text-[#39ff14] text-xs font-medium">
              <Check className="w-3.5 h-3.5" />
              Saved
            </div>
          ) : (
            <div className="flex items-center gap-0.5">
              <button
                onClick={(e) => { e.stopPropagation(); saveRepo(); }}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-l-lg bg-[#b44dff]/10 hover:bg-[#b44dff]/20 border border-[#b44dff]/30 text-[#b44dff] text-xs font-medium transition-all disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BookmarkPlus className="w-3.5 h-3.5" />
                )}
                Save
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowCollections(!showCollections);
                  fetchCollections();
                }}
                className="px-1.5 py-1.5 rounded-r-lg bg-[#b44dff]/10 hover:bg-[#b44dff]/20 border border-l-0 border-[#b44dff]/30 text-[#b44dff] transition-all"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Collection Dropdown */}
          {showCollections && (
            <div className="absolute right-0 top-full mt-1 w-48 py-1 rounded-lg bg-[#16162a] border border-[#b44dff]/30 shadow-xl z-10">
              {loadingCollections ? (
                <div className="px-3 py-2 text-xs text-[#8888aa] text-center">
                  Loading...
                </div>
              ) : collections.length === 0 ? (
                <div className="px-3 py-2 text-xs text-[#8888aa] text-center">
                  No collections yet
                </div>
              ) : (
                <>
                  <div className="px-3 py-1.5 text-[10px] text-[#8888aa] uppercase tracking-wider font-bold">
                    Save to Collection
                  </div>
                  {collections.map((col) => (
                    <button
                      key={col.id}
                      onClick={() => saveRepo(col.id)}
                      className="w-full text-left px-3 py-1.5 text-xs text-[#e0e0ff] hover:bg-[#b44dff]/10 transition-colors flex items-center gap-2"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: col.color }}
                      />
                      {col.name}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
