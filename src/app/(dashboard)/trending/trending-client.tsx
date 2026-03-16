"use client";

import { useState, useEffect, useCallback } from "react";
import { Sparkles, ExternalLink, RefreshCw, AlertCircle } from "lucide-react";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { TrendingActionButtons } from "@/components/trending/action-buttons";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import type { RepoCardData } from "@/components/dashboard/repo-card";

interface Recommendation {
  githubId: number;
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  url: string;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  reason: string;
}

export function TrendingClient() {
  return (
    <ToastProvider>
      <TrendingClientInner />
    </ToastProvider>
  );
}

function recommendationToRepoCardData(rec: Recommendation): RepoCardData {
  return {
    id: `github:${rec.fullName}`,
    name: rec.name,
    owner: rec.owner,
    fullName: rec.fullName,
    description: rec.description,
    language: rec.language,
    stargazersCount: rec.stargazersCount,
    forksCount: rec.forksCount,
    source: "trending",
    lastActivityAt: null,
    latestRelease: null,
    url: rec.url,
    tags: [],
  };
}

function TrendingClientInner() {
  const { showToast } = useToast();
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Batch status state
  const [repoStatuses, setRepoStatuses] = useState<Record<string, { starred: boolean; forked: boolean }>>({});
  const [statusLoading, setStatusLoading] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const handleViewerClose = useCallback(() => setSelectedRepo(null), []);

  const fetchRecommendations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/trending");
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch recommendations");
      }

      setRecommendations(data.recommendations || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecommendations();
  }, []);

  // Fetch star/fork status after recommendations load
  useEffect(() => {
    if (recommendations.length === 0 || loading) return;
    setStatusLoading(true);
    const fullNames = recommendations.map(r => r.fullName).join(",");
    fetch(`/api/github/status?repos=${encodeURIComponent(fullNames)}`)
      .then(res => res.json())
      .then(data => {
        if (data.rateLimitReset) {
          setRateLimited(true);
        }
        const statuses = data.statuses || data;
        setRepoStatuses(statuses);
      })
      .catch(() => {
        // Silent fail -- buttons will show default unstarred/unforked state
      })
      .finally(() => setStatusLoading(false));
  }, [recommendations, loading]);

  const handleRateLimitHit = useCallback((resetTimestamp: number) => {
    setRateLimited(true);
    const resetDate = new Date(resetTimestamp * 1000);
    const minutes = Math.max(1, Math.ceil((resetDate.getTime() - Date.now()) / 60000));
    showToast({ type: "warning", message: `GitHub rate limit reached. Try again in ${minutes} minutes.` });
  }, [showToast]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-6 bg-[#16162a] rounded-xl border border-[#ff8c00]/20 shadow-[0_0_30px_rgba(255,140,0,0.05)]">
        <RefreshCw className="w-12 h-12 text-[#ff8c00] animate-spin" style={{ filter: "drop-shadow(0 0 10px rgba(255,140,0,0.5))" }} />
        <div className="text-center">
          <h3 className="text-lg font-medium text-[#e0e0ff] mb-2">Analyzing your interests...</h3>
          <p className="text-sm text-[#8888aa] max-w-sm">
            Claude is reviewing your existing repositories and matching them against the top trending projects on GitHub right now. This usually takes 10-15 seconds.
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 bg-[#16162a] rounded-xl border border-red-500/30">
        <AlertCircle className="w-10 h-10 text-red-400" />
        <p className="text-red-400 font-medium">{error}</p>
        <button
          onClick={fetchRecommendations}
          className="px-4 py-2 mt-2 bg-red-400/10 hover:bg-red-400/20 text-red-400 rounded-lg text-sm transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (recommendations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-[#8888aa] bg-[#16162a] rounded-xl border border-gray-800">
        <p>No recommendations could be generated at this time.</p>
      </div>
    );
  }

  const handleCardClick = (rec: Recommendation) => {
    setSelectedRepo(recommendationToRepoCardData(rec));
  };

  return (
    <>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <p className="text-[#8888aa] font-medium text-sm flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#ff8c00]" />
            Top {recommendations.length} AI Matches
          </p>
          <button
            onClick={fetchRecommendations}
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-[#ff8c00]/10 text-[#ff8c00] hover:bg-[#ff8c00]/20 rounded-lg transition-colors border border-[#ff8c00]/20"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Matches
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5">
          {recommendations.map((repo) => (
            <div
              key={repo.githubId}
              onClick={() => handleCardClick(repo)}
              className="flex flex-col bg-[#16162a] border border-[#ff8c00]/20 rounded-xl overflow-hidden hover:border-[#ff8c00]/50 transition-colors shadow-[0_4px_20px_rgba(0,0,0,0.2)] cursor-pointer"
            >
              {/* AI Explanation Header */}
              <div className="bg-[#ff8c00]/5 px-5 py-4 border-b border-[#ff8c00]/10 flex gap-4">
                <Sparkles className="w-6 h-6 text-[#ff8c00] shrink-0 mt-0.5" style={{ filter: "drop-shadow(0 0 8px rgba(255,140,0,0.6))" }} />
                <div>
                  <h4 className="text-xs font-bold text-[#ff8c00] uppercase tracking-wider mb-1">Why Claude Recommends This</h4>
                  <p className="text-[#e0e0ff] text-sm leading-relaxed">{repo.reason}</p>
                </div>
              </div>

              {/* Repo Info */}
              <div className="p-5 flex flex-col gap-4">
                <div className="flex-1">
                  <a
                    href={repo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <h3 className="text-xl font-bold text-[#e0e0ff] group-hover:text-[#00f0ff] transition-colors">
                      {repo.fullName}
                    </h3>
                    <ExternalLink className="w-4 h-4 text-[#8888aa] group-hover:text-[#00f0ff] opacity-0 group-hover:opacity-100 transition-all" />
                  </a>

                  {repo.description && (
                    <p className="text-[#8888aa] text-sm mt-2 line-clamp-2">
                      {repo.description}
                    </p>
                  )}

                  {repo.language && (
                    <div className="flex items-center gap-4 mt-4 text-xs font-medium text-[#8888aa]">
                      <span className="flex items-center gap-1.5 px-2 py-1 bg-[#22223a] rounded-md border border-gray-700/50">
                        <span className="w-2 h-2 rounded-full bg-[#00f0ff]"></span>
                        {repo.language}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div onClick={(e) => e.stopPropagation()}>
                <TrendingActionButtons
                  fullName={repo.fullName}
                  initialStarCount={repo.stargazersCount}
                  initialForkCount={repo.forksCount}
                  initialStarred={repoStatuses[repo.fullName]?.starred ?? false}
                  initialForked={repoStatuses[repo.fullName]?.forked ?? false}
                  statusLoading={statusLoading}
                  rateLimited={rateLimited}
                  onRateLimitHit={handleRateLimitHit}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      {selectedRepo && <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />}
    </>
  );
}
