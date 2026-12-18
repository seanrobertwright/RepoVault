"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import {
  GitCompareArrows,
  Share2,
  Save,
  History,
  Check,
  Clipboard,
  Trash2,
} from "lucide-react";
import {
  MAX_COMPARED_REPOS,
  type ComparePageData,
  type CompareRepoData,
  type SavedComparison,
} from "./types";
import { RepoSelector } from "@/components/compare/repo-selector";
import { EmptyState } from "@/components/ui/empty-state";
import { ComparisonTable } from "@/components/compare/comparison-table";
import { ComparisonCharts } from "@/components/compare/comparison-charts";
import { ActivityTimeline } from "@/components/compare/activity-timeline";
import type {
  NewComparison,
  RepoDetails,
  SavedComparison as SavedComparisonAnswer,
} from "@/generated/api-types";

/** A repo from GitHub, in the shape of a saved one. */
function toCompareRepo(details: RepoDetails): CompareRepoData {
  return {
    ...details,
    description: details.description ?? null,
    language: details.language ?? null,
    homepage: details.homepage ?? null,
    lastActivityAt: details.lastActivityAt ?? null,
    latestRelease: details.latestRelease ?? null,
    latestReleaseAt: details.latestReleaseAt ?? null,
    createdAt: details.createdAt ?? "",
  };
}

// Color assignment for compared repos
const REPO_COLORS = ["#00e5ff", "#ff4081", "#7c4dff", "#ffab00", "#00e676", "#ff6e40"];

export function CompareClient({
  allRepos: initialRepos,
  savedComparisons: initialSaved,
  dataAsOf,
  repoIds,
  addRepo,
  addRepoExistingId,
}: ComparePageData & {
  /** The repos the address asks to select. Unknown ones are ignored. */
  repoIds: string[];
  addRepo?: string | null;
  addRepoExistingId?: string | null;
}) {
  const [allRepos, setAllRepos] = useState<CompareRepoData[]>(initialRepos);
  const repoSelectorRef = useRef<HTMLDivElement>(null);

  const [selectedRepoIds, setSelectedRepoIds] = useState<string[]>(() =>
    repoIds.filter((id) => initialRepos.some((r) => r.id === id)).slice(0, MAX_COMPARED_REPOS)
  );
  const [savedComparisons, setSavedComparisons] =
    useState<SavedComparison[]>(initialSaved);
  const [showHistory, setShowHistory] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(false);

  // Handle ?add=owner/repo flow from trending cards. A repo we already have is
  // selected here, once per link, so the user can still deselect it.
  const syntheticId = addRepo ? `github:${addRepo}` : null;
  const linkedRepoId = !addRepo
    ? null
    : addRepoExistingId ??
      (allRepos.some((r) => r.id === syntheticId) ? syntheticId : null);
  const [handledRepoId, setHandledRepoId] = useState<string | null>(null);
  if (linkedRepoId !== handledRepoId) {
    setHandledRepoId(linkedRepoId);
    if (
      linkedRepoId &&
      !selectedRepoIds.includes(linkedRepoId) &&
      selectedRepoIds.length < MAX_COMPARED_REPOS
    ) {
      setSelectedRepoIds([...selectedRepoIds, linkedRepoId]);
    }
  }

  // Any other repo is fetched from the GitHub API, then selected.
  useEffect(() => {
    if (!addRepo || linkedRepoId) return;

    fetch(`/api/github/repo?fullName=${encodeURIComponent(addRepo)}`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch repo");
        return res.json() as Promise<RepoDetails>;
      })
      .then((details) => {
        const repo = toCompareRepo(details);
        setAllRepos((prev) => {
          if (prev.some((r) => r.id === repo.id)) return prev;
          return [...prev, repo];
        });
        setSelectedRepoIds((prev) => {
          if (prev.includes(repo.id)) return prev;
          if (prev.length >= MAX_COMPARED_REPOS) return prev;
          return [...prev, repo.id];
        });
      })
      .catch(() => {
        // Silent fail — repo just won't appear in comparison
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addRepo, addRepoExistingId]);

  const selectedRepos = useMemo(
    () =>
      selectedRepoIds
        .map((id) => allRepos.find((r) => r.id === id))
        .filter(Boolean) as CompareRepoData[],
    [selectedRepoIds, allRepos]
  );

  const handleSelectRepo = useCallback(
    (repoId: string) => {
      setSelectedRepoIds((prev) => {
        if (prev.includes(repoId)) {
          return prev.filter((id) => id !== repoId);
        }
        if (prev.length >= MAX_COMPARED_REPOS) return prev;
        return [...prev, repoId];
      });
    },
    []
  );

  const handleRemoveRepo = useCallback((repoId: string) => {
    setSelectedRepoIds((prev) => prev.filter((id) => id !== repoId));
  }, []);

  const handleClearAll = useCallback(() => {
    setSelectedRepoIds([]);
  }, []);

  // Generate shareable URL
  const shareUrl = useMemo(() => {
    if (selectedRepoIds.length < 2) return "";
    if (typeof window === "undefined") return "";
    const url = new URL(window.location.origin + "/compare");
    url.searchParams.set("repos", selectedRepoIds.join(","));
    return url.toString();
  }, [selectedRepoIds]);

  const handleCopyUrl = useCallback(async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    } catch {
      // fallback
    }
  }, [shareUrl]);

  const handleCopySummary = useCallback(async () => {
    if (selectedRepos.length < 2) return;
    const lines = ["Repo Comparison Summary", "=".repeat(40), ""];
    for (const repo of selectedRepos) {
      lines.push(`${repo.fullName}`);
      lines.push(`  Stars: ${repo.stargazersCount.toLocaleString()}`);
      lines.push(`  Forks: ${repo.forksCount.toLocaleString()}`);
      lines.push(`  Issues: ${repo.openIssuesCount.toLocaleString()}`);
      lines.push(`  Language: ${repo.language || "N/A"}`);
      lines.push(
        `  Last Activity: ${repo.lastActivityAt ? new Date(repo.lastActivityAt).toLocaleDateString() : "N/A"}`
      );
      lines.push(`  URL: ${repo.url}`);
      lines.push("");
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    } catch {
      // fallback
    }
  }, [selectedRepos]);

  const handleSaveComparison = useCallback(async () => {
    if (selectedRepos.length < 2) return;
    // An older comparison can hold a repo that isn't ours, which the API refuses.
    const repoIds = selectedRepos.map((r) => r.id);
    try {
      const title = selectedRepos.map((r) => r.name).join(" vs ");
      const res = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoIds, title } satisfies NewComparison),
      });
      if (res.ok) {
        const data: SavedComparisonAnswer = await res.json();
        setSavedComparisons((prev) => [
          {
            id: data.comparison.id,
            title,
            repoIds,
            repos: selectedRepos.map((r) => ({
              id: r.id,
              name: r.name,
              owner: r.owner,
              fullName: r.fullName,
            })),
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        setSaveFeedback(true);
        setTimeout(() => setSaveFeedback(false), 2000);
      }
    } catch {
      // ignore
    }
  }, [selectedRepos]);

  const handleLoadComparison = useCallback((comp: SavedComparison) => {
    setSelectedRepoIds(comp.repoIds);
    setShowHistory(false);
  }, []);

  // Empty-state primary action: bring the always-rendered RepoSelector into
  // view and focus its search input (no new data path).
  const handleFocusRepoSelector = useCallback(() => {
    const wrapper = repoSelectorRef.current;
    if (!wrapper) return;
    wrapper.scrollIntoView({ behavior: "smooth", block: "start" });
    wrapper.querySelector("input")?.focus();
  }, []);

  const handleDeleteComparison = useCallback(async (id: string) => {
    try {
      await fetch(`/api/compare/${id}`, { method: "DELETE" });
      setSavedComparisons((prev) => prev.filter((c) => c.id !== id));
    } catch {
      // ignore
    }
  }, []);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground tracking-tight flex items-center gap-3">
            <GitCompareArrows className="w-6 h-6 text-foreground" />
            Repo Comparison
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Select 2-{MAX_COMPARED_REPOS} repositories to compare side-by-side
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* History button */}
          <button
            onClick={() => setShowHistory(!showHistory)}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-all duration-200 ${
              showHistory
                ? "border-ring/50 text-ring bg-ring/10"
                : "border-destructive/20 text-muted-foreground hover:text-foreground hover:border-destructive/40"
            }`}
          >
            <History className="w-4 h-4" />
            History
            {savedComparisons.length > 0 && (
              <span className="text-xs bg-ring/20 text-ring px-1.5 py-0.5 rounded-full">
                {savedComparisons.length}
              </span>
            )}
          </button>

          {/* Save button */}
          {selectedRepos.length >= 2 && (
            <button
              onClick={handleSaveComparison}
              className="flex items-center gap-2 px-3 py-2 rounded-lg border border-chart-5/20 text-chart-5 hover:bg-chart-5/10 hover:border-chart-5/40 text-sm font-medium transition-all duration-200"
            >
              {saveFeedback ? (
                <Check className="w-4 h-4" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {saveFeedback ? "Saved!" : "Save"}
            </button>
          )}

          {/* Share / Copy buttons */}
          {selectedRepos.length >= 2 && (
            <>
              <button
                onClick={handleCopyUrl}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-primary/20 text-primary hover:bg-primary/10 hover:border-primary/40 text-sm font-medium transition-all duration-200"
                title="Copy shareable URL"
              >
                {copyFeedback ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
                {copyFeedback ? "Copied!" : "Share URL"}
              </button>
              <button
                onClick={handleCopySummary}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-destructive/20 text-destructive hover:bg-destructive/10 hover:border-destructive/40 text-sm font-medium transition-all duration-200"
                title="Copy comparison summary"
              >
                <Clipboard className="w-4 h-4" />
                Summary
              </button>
            </>
          )}
        </div>
      </div>

      {/* Saved comparisons history panel */}
      {showHistory && (
        <div className="bg-card border border-ring/30 rounded-xl p-4">
          <h3 className="text-sm font-semibold text-ring mb-3 flex items-center gap-2">
            <History className="w-4 h-4" />
            Recent Comparisons
          </h3>
          {savedComparisons.length === 0 ? (
            <p className="text-sm text-muted-foreground">No saved comparisons yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {savedComparisons.map((comp) => (
                <div
                  key={comp.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-destructive/10 hover:border-ring/30 transition-colors group"
                >
                  <button
                    onClick={() => handleLoadComparison(comp)}
                    className="flex-1 text-left"
                  >
                    <span className="text-sm text-foreground font-medium">
                      {comp.title || comp.repos.map((r) => r.name).join(" vs ")}
                    </span>
                    <span className="text-xs text-muted-foreground ml-3">
                      {new Date(comp.createdAt).toLocaleDateString()}
                    </span>
                  </button>
                  <button
                    onClick={() => handleDeleteComparison(comp.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-muted-foreground hover:text-destructive transition-all"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Repo Selector */}
      <div ref={repoSelectorRef}>
        <RepoSelector
          allRepos={allRepos}
          selectedRepoIds={selectedRepoIds}
          onSelectRepo={handleSelectRepo}
          onRemoveRepo={handleRemoveRepo}
          onClearAll={handleClearAll}
          repoColors={REPO_COLORS}
        />
      </div>

      {/* Comparison content */}
      {selectedRepos.length >= 2 ? (
        <div className="flex flex-col gap-6">
          {/* Side-by-side comparison table */}
          <ComparisonTable repos={selectedRepos} repoColors={REPO_COLORS} dataAsOf={dataAsOf} />

          {/* Visual charts */}
          <ComparisonCharts repos={selectedRepos} repoColors={REPO_COLORS} />

          {/* Activity timeline */}
          <ActivityTimeline repos={selectedRepos} repoColors={REPO_COLORS} />
        </div>
      ) : (
        <EmptyState
          icon={GitCompareArrows}
          title="Compare repos side by side"
          description={`Stack up to ${MAX_COMPARED_REPOS} on stars, forks, activity and language. Pick your first two to begin.`}
          primaryAction={{ label: "Add a repo", onClick: handleFocusRepoSelector }}
          secondaryAction={
            savedComparisons.length > 0
              ? {
                  label: "Use last comparison",
                  onClick: () => handleLoadComparison(savedComparisons[0]),
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
