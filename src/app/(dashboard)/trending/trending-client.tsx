"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Sparkles, ExternalLink, RefreshCw, AlertCircle, TrendingUp } from "lucide-react";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { TrendingActionButtons } from "@/components/trending/action-buttons";
import { TrendingFilters } from "@/components/trending/trending-filters";
import { FeedbackButtons } from "@/components/trending/feedback-buttons";
import { DismissButton } from "@/components/trending/dismiss-button";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import { AddToProjectButton } from "@/components/projects/add-to-project-button";
import type { RepoCardData } from "@/components/dashboard/repo-card";

interface ForYouRepo {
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
  topics: string[];
}

interface ExploreRepo {
  githubId: number;
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  url: string;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  topics: string[];
}

// Helper: read recently viewed repos from sessionStorage
function getRecentlyViewed(): string[] {
  try {
    const stored = sessionStorage.getItem('recentlyViewed');
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

// Helper: track a repo view in sessionStorage (call when GitHubViewerPane opens)
function trackRepoView(fullName: string) {
  try {
    const viewed = getRecentlyViewed();
    // Keep unique, most recent first, max 20
    const updated = [fullName, ...viewed.filter(v => v !== fullName)].slice(0, 20);
    sessionStorage.setItem('recentlyViewed', JSON.stringify(updated));
  } catch {
    // sessionStorage unavailable -- silently skip
  }
}

function recommendationToRepoCardData(repo: ForYouRepo | ExploreRepo): RepoCardData {
  return {
    id: `github:${repo.fullName}`,
    name: repo.name,
    owner: repo.owner,
    fullName: repo.fullName,
    description: repo.description,
    language: repo.language,
    stargazersCount: repo.stargazersCount,
    forksCount: repo.forksCount,
    source: "trending",
    lastActivityAt: null,
    latestRelease: null,
    url: repo.url,
    tags: [],
  };
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function TrendingClient() {
  return (
    <ToastProvider>
      <TrendingClientInner />
    </ToastProvider>
  );
}

function TrendingClientInner() {
  const { showToast } = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [forYou, setForYou] = useState<ForYouRepo[]>([]);
  const [explore, setExplore] = useState<ExploreRepo[]>([]);
  const [timeWindow, setTimeWindow] = useState<'day' | 'week' | 'month'>('week');
  const [language, setLanguage] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ source: 'ai-agent' | 'fallback'; cachedAt?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Batch status state
  const [repoStatuses, setRepoStatuses] = useState<Record<string, { starred: boolean; forked: boolean }>>({});
  const [statusLoading, setStatusLoading] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const handleViewerClose = useCallback(() => setSelectedRepo(null), []);

  // Derive available languages from loaded repos
  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    [...forYou, ...explore].forEach(r => { if (r.language) langs.add(r.language); });
    return Array.from(langs).sort();
  }, [forYou, explore]);

  // Initialize from URL params on mount
  useEffect(() => {
    const urlWindow = searchParams.get('window');
    if (urlWindow && ['day', 'week', 'month'].includes(urlWindow)) {
      setTimeWindow(urlWindow as 'day' | 'week' | 'month');
    }
    const urlLang = searchParams.get('language');
    if (urlLang) setLanguage(urlLang);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchTrending = useCallback(async (tw: typeof timeWindow, lang: typeof language) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set('window', tw);
    if (lang) params.set('language', lang);

    // Send recently viewed repos for activity-weighted scoring
    const recentlyViewed = getRecentlyViewed();
    if (recentlyViewed.length > 0) {
      params.set('recentlyViewed', recentlyViewed.join(','));
    }

    try {
      const res = await fetch(`/api/trending?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch");

      setForYou(data.forYou || []);
      setExplore(data.explore || []);
      setMeta(data.meta || null);

      // Update URL
      const urlParams = new URLSearchParams();
      if (tw !== 'week') urlParams.set('window', tw);
      if (lang) urlParams.set('language', lang);
      const qs = urlParams.toString();
      router.push(`/trending${qs ? '?' + qs : ''}`, { scroll: false });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [router]);

  // Initial fetch
  useEffect(() => {
    const urlWindow = searchParams.get('window');
    const tw = (urlWindow && ['day', 'week', 'month'].includes(urlWindow))
      ? urlWindow as 'day' | 'week' | 'month'
      : 'week';
    const lang = searchParams.get('language') || null;
    fetchTrending(tw, lang);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch star/fork status after repos load
  useEffect(() => {
    const allRepos = [...forYou, ...explore];
    if (allRepos.length === 0 || loading) return;
    setStatusLoading(true);
    const fullNames = allRepos.map(r => r.fullName).join(",");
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
  }, [forYou, explore, loading]);

  const handleRateLimitHit = useCallback((resetTimestamp: number) => {
    setRateLimited(true);
    const resetDate = new Date(resetTimestamp * 1000);
    const minutes = Math.max(1, Math.ceil((resetDate.getTime() - Date.now()) / 60000));
    showToast({ type: "warning", message: `GitHub rate limit reached. Try again in ${minutes} minutes.` });
  }, [showToast]);

  const handleTimeWindowChange = useCallback((tw: 'day' | 'week' | 'month') => {
    setTimeWindow(tw);
    fetchTrending(tw, language);
  }, [language, fetchTrending]);

  const handleLanguageChange = useCallback((lang: string | null) => {
    setLanguage(lang);
    fetchTrending(timeWindow, lang);
  }, [timeWindow, fetchTrending]);

  const handleDismiss = useCallback((repoFullName: string) => {
    setForYou(prev => prev.filter(r => r.fullName !== repoFullName));
    setExplore(prev => prev.filter(r => r.fullName !== repoFullName));

    const repoName = repoFullName.split('/').pop() || repoFullName;
    showToast({
      type: 'info',
      message: `Dismissed ${repoName}.`,
      action: {
        label: 'Undo',
        onClick: async () => {
          // Undo: re-fetch to restore
          await fetch('/api/dismissed', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ repoFullName }),
          });
          fetchTrending(timeWindow, language);
        }
      }
    });
  }, [showToast, timeWindow, language, fetchTrending]);

  const handleCardClick = useCallback((repo: ForYouRepo | ExploreRepo) => {
    trackRepoView(repo.fullName); // Track activity for weighted context
    setSelectedRepo(recommendationToRepoCardData(repo));
  }, []);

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
          onClick={() => fetchTrending(timeWindow, language)}
          className="px-4 py-2 mt-2 bg-red-400/10 hover:bg-red-400/20 text-red-400 rounded-lg text-sm transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-6">
        {/* Filter Bar */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <TrendingFilters
            timeWindow={timeWindow}
            language={language}
            languages={availableLanguages}
            onTimeWindowChange={handleTimeWindowChange}
            onLanguageChange={handleLanguageChange}
          />
          <div className="flex items-center gap-3">
            {meta?.cachedAt && (
              <span className="text-[10px] text-[#8888aa]">
                Updated {timeAgo(meta.cachedAt)}
              </span>
            )}
            <button
              onClick={() => fetchTrending(timeWindow, language)}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-[#ff8c00]/10 text-[#ff8c00] hover:bg-[#ff8c00]/20 rounded-lg transition-colors border border-[#ff8c00]/20"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Matches
            </button>
          </div>
        </div>

        {/* Source Badge */}
        {meta && (
          <span className="text-[10px] text-[#8888aa]">
            {meta.source === 'ai-agent' ? 'Ranked by Claude' : 'Ranked by relevance'}
          </span>
        )}

        {/* "Recommended for You" Section */}
        <section>
          <h2 className="text-sm text-[#8888aa] flex items-center gap-2 mb-4">
            <Sparkles className="w-4 h-4 text-[#ff8c00]" />
            Recommended for You
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#ff8c00]/10 text-[#ff8c00] border border-[#ff8c00]/20">{forYou.length}</span>
          </h2>
          {forYou.length === 0 ? (
            <div className="bg-[#16162a] rounded-xl border border-[#ff8c00]/20 py-16 text-center">
              <Sparkles className="w-10 h-10 text-[#ff8c00] mx-auto mb-4" style={{ filter: "drop-shadow(0 0 15px rgba(255,140,0,0.4))" }} />
              <h3 className="text-[#e0e0ff] font-medium mb-2">No personalized recommendations yet</h3>
              <p className="text-sm text-[#8888aa] max-w-sm mx-auto">Star and fork some repos to help Claude learn your interests. Check out what&apos;s trending below.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5">
              {forYou.map(repo => (
                <div key={repo.githubId} className="relative group">
                  <DismissButton repoFullName={repo.fullName} onDismiss={handleDismiss} />
                  <div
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
                          className="group/link flex items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <h3 className="text-xl font-bold text-[#e0e0ff] group-hover/link:text-[#00f0ff] transition-colors">
                            {repo.fullName}
                          </h3>
                          <ExternalLink className="w-4 h-4 text-[#8888aa] group-hover/link:text-[#00f0ff] opacity-0 group-hover/link:opacity-100 transition-all" />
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

                    {/* Action Buttons + Feedback */}
                    <div onClick={(e) => e.stopPropagation()} className="flex items-center justify-between px-5 py-3 border-t border-[#ff8c00]/10">
                      <div className="flex items-center gap-2">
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
                        <AddToProjectButton
                          repoId={`github:${repo.fullName}`}
                          repoFullName={repo.fullName}
                          variant="icon"
                        />
                      </div>
                      <FeedbackButtons repoFullName={repo.fullName} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 48px gap between sections */}
        <div className="h-12" />

        {/* "Trending on GitHub" Section */}
        <section>
          <h2 className="text-sm text-[#8888aa] flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-[#00f0ff]" />
            Trending on GitHub
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#00f0ff]/10 text-[#00f0ff] border border-[#00f0ff]/20">{explore.length}</span>
          </h2>
          {explore.length === 0 ? (
            <div className="bg-[#16162a] rounded-xl border border-gray-700/50 py-16 text-center">
              <AlertCircle className="w-10 h-10 text-[#8888aa] mx-auto mb-4" />
              <h3 className="text-[#e0e0ff] font-medium mb-2">No trending repos found</h3>
              <p className="text-sm text-[#8888aa] max-w-sm mx-auto">GitHub&apos;s trending data is temporarily unavailable. Try refreshing in a few minutes.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5">
              {explore.map(repo => (
                <div key={repo.githubId} className="relative group">
                  <DismissButton repoFullName={repo.fullName} onDismiss={handleDismiss} />
                  <div
                    onClick={() => handleCardClick(repo)}
                    className="flex flex-col bg-[#16162a] border border-[#00f0ff]/10 rounded-xl overflow-hidden hover:border-[#00f0ff]/30 transition-colors shadow-[0_4px_20px_rgba(0,0,0,0.2)] cursor-pointer"
                  >
                    {/* Repo Info */}
                    <div className="p-5 flex flex-col gap-4">
                      <div className="flex-1">
                        <a
                          href={repo.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group/link flex items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <h3 className="text-xl font-bold text-[#e0e0ff] group-hover/link:text-[#00f0ff] transition-colors">
                            {repo.fullName}
                          </h3>
                          <ExternalLink className="w-4 h-4 text-[#8888aa] group-hover/link:text-[#00f0ff] opacity-0 group-hover/link:opacity-100 transition-all" />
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
                    <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-2 px-5 py-3 border-t border-[#00f0ff]/10">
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
                      <AddToProjectButton
                        repoId={`github:${repo.fullName}`}
                        repoFullName={repo.fullName}
                        variant="icon"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {selectedRepo && <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />}
    </>
  );
}
