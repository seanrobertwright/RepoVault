"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams, useRouter } from "@/shell/navigation";
import { Sparkles, ExternalLink, RefreshCw, AlertCircle, TrendingUp, Zap } from "lucide-react";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { TrendingActionButtons } from "@/components/trending/action-buttons";
import { TrendingFilters, type TimeWindow } from "@/components/trending/trending-filters";
import { TrendingRefresh } from "@/components/trending/trending-refresh";
import { FeedbackButtons } from "@/components/trending/feedback-buttons";
import { DismissButton } from "@/components/trending/dismiss-button";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import { AddToProjectButton } from "@/components/projects/add-to-project-button";
import { DraggableRepoCard } from "@/components/dnd/draggable-repo-card";
import type { RepoCardData } from "@/components/dashboard/repo-card";
import { SortDropdown } from "@/components/dashboard/sort-dropdown";
import { sortRepos } from "@/lib/sort-repos";
import { useDashboardStore } from "@/stores/dashboard-store";
import { RateLimitNotice } from "@/components/rate-limit-notice";
import { errorMessage } from "@/lib/errors";
import type {
  ErrorBody,
  RecommendedRepo,
  RecommendedTrendingRepo,
  StarsAndForks,
  TrendingAnswer,
  TrendingMeta,
  TrendingRepo,
  TrendingRepos,
  UserSettings,
} from "@/generated/api-types";

type ForYouRepo = RecommendedTrendingRepo;
type ExploreRepo = TrendingRepo;

/** Whether GitHub's search rate limit stopped the trending page. */
function isRateLimited(answer: TrendingAnswer): answer is Exclude<TrendingAnswer, TrendingRepos> {
  return Object.hasOwn(answer, "rateLimited");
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
    description: repo.description ?? null,
    language: repo.language ?? null,
    stargazersCount: repo.stargazersCount,
    forksCount: repo.forksCount,
    source: "trending",
    lastActivityAt: null,
    latestRelease: null,
    url: repo.url,
    tags: [],
  };
}

export function TrendingClient() {
  return (
    <ToastProvider>
      <TrendingClientInner />
    </ToastProvider>
  );
}

function parseTimeWindow(value: string | null): TimeWindow {
  return value === 'day' || value === 'month' ? value : 'week';
}

function formatModelLabel(model?: string): string {
  if (!model) return "AI";
  if (model.includes("claude")) return "Claude";
  if (model.includes("gemini")) return "Gemini";
  if (model.includes("gpt")) return "GPT";
  return "AI";
}

function TrendingClientInner() {
  const { showToast } = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { sortPreference, setSortPreference } = useDashboardStore();

  const [forYou, setForYou] = useState<ForYouRepo[]>([]);
  const [explore, setExplore] = useState<ExploreRepo[]>([]);
  const [timeWindow, setTimeWindow] = useState(() => parseTimeWindow(searchParams.get('window')));
  const [language, setLanguage] = useState(() => searchParams.get('language') || null);
  const [sortMode, setSortMode] = useState<'personalized' | 'trending'>('personalized');
  const [meta, setMeta] = useState<TrendingMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Batch status state
  const [repoStatuses, setRepoStatuses] = useState<Record<string, { starred: boolean; forked: boolean }>>({});
  const [statusLoading, setStatusLoading] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  // FOUND-05: the trending-fetch rate limit (from /api/trending), distinct from
  // the `rateLimited` boolean above which governs the per-card star/fork status
  // buttons. Holds the reset epoch (seconds) so the notice can count down; null
  // when not rate-limited.
  const [trendingRateLimit, setTrendingRateLimit] = useState<number | null>(null);
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const [trendingLimit, setTrendingLimit] = useState<number>(10);
  const [recommendedLimit, setRecommendedLimit] = useState<number>(10);
  const handleViewerClose = useCallback(() => setSelectedRepo(null), []);

  // Derive available languages from loaded repos
  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    [...forYou, ...explore].forEach(r => { if (r.language) langs.add(r.language); });
    return Array.from(langs).sort();
  }, [forYou, explore]);

  // Sort each section by converting to RepoCardData, sorting, then mapping back to original repos
  const sortedForYou = useMemo(() => {
    const cardPairs = forYou.map((repo) => ({ repo, card: recommendationToRepoCardData(repo) }));
    const sortedCards = sortRepos(cardPairs.map((p) => p.card), sortPreference);
    return sortedCards.map((card) => cardPairs.find((p) => p.card.fullName === card.fullName)!);
  }, [forYou, sortPreference]);

  const sortedExplore = useMemo(() => {
    const cardPairs = explore.map((repo) => ({ repo, card: recommendationToRepoCardData(repo) }));
    const sortedCards = sortRepos(cardPairs.map((p) => p.card), sortPreference);
    return sortedCards.map((card) => cardPairs.find((p) => p.card.fullName === card.fullName)!);
  }, [explore, sortPreference]);

  // Only the newest request may fill the page
  const latestRequest = useRef(0);
  const fetchTrending = useCallback(async (tw: typeof timeWindow, lang: typeof language, refresh = false, repoLimit?: number, recLimit?: number) => {
    latestRequest.current += 1;
    const request = latestRequest.current;
    setLoading(true);
    setError(null);
    setTrendingRateLimit(null);
    const params = new URLSearchParams();
    params.set('window', tw);
    if (lang) params.set('language', lang);
    params.set('sort', sortMode);
    if (refresh) params.set('refresh', 'true');
    const effectiveLimit = repoLimit ?? trendingLimit;
    params.set('limit', String(effectiveLimit));
    const effectiveRecLimit = recLimit ?? recommendedLimit;
    params.set('recommendedLimit', String(effectiveRecLimit));

    // Send recently viewed repos for activity-weighted scoring
    const recentlyViewed = getRecentlyViewed();
    if (recentlyViewed.length > 0) {
      params.set('recentlyViewed', recentlyViewed.join(','));
    }

    try {
      const res = await fetch(`/api/trending?${params.toString()}`);
      if (!res.ok) {
        const failure: Partial<ErrorBody> = await res.json().catch(() => ({}));
        if (request !== latestRequest.current) return;
        throw new Error(failure.error || "Failed to fetch");
      }
      const data: TrendingAnswer = await res.json();
      if (request !== latestRequest.current) return;

      // FOUND-05: recoverable rate limit — show the chart-4 countdown notice in
      // the Trending section instead of an ambiguous empty list. resetAt is
      // epoch seconds; the notice does the *1000.
      if (isRateLimited(data)) {
        setForYou([]);
        setExplore([]);
        setMeta(null);
        setTrendingRateLimit(data.resetAt ?? Math.floor(Date.now() / 1000));
        return;
      }

      setForYou(data.forYou ?? []);
      setExplore(data.explore ?? []);
      setMeta(data.meta ?? null);

      // Update URL
      const urlParams = new URLSearchParams();
      if (tw !== 'week') urlParams.set('window', tw);
      if (lang) urlParams.set('language', lang);
      const qs = urlParams.toString();
      router.push(`/trending${qs ? '?' + qs : ''}`, { scroll: false });
    } catch (err) {
      if (request === latestRequest.current) setError(errorMessage(err, "Failed to fetch"));
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [router, sortMode, trendingLimit, recommendedLimit]);

  // Load user's trending repo count setting, then initial fetch
  useEffect(() => {
    let cancelled = false;
    async function init() {
      let repoLimit = 10;
      let recLimit = 10;
      try {
        const settingsRes = await fetch("/api/settings/sync");
        if (settingsRes.ok) {
          const settingsData: UserSettings = await settingsRes.json();
          repoLimit = settingsData.trendingRepoCount ?? 10;
          recLimit = settingsData.recommendedRepoCount ?? 10;
          setTrendingLimit(repoLimit);
          setRecommendedLimit(recLimit);
        }
      } catch {
        // Use default
      }
      if (!cancelled) fetchTrending(timeWindow, language, false, repoLimit, recLimit);
    }
    init();
    return () => {
      cancelled = true;
      latestRequest.current += 1;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch star/fork status after repos load
  useEffect(() => {
    const allRepos = [...forYou, ...explore];
    if (allRepos.length === 0 || loading) return;
    const fullNames = allRepos.map(r => r.fullName).join(",");
    let cancelled = false;
    async function fetchStatuses() {
      setStatusLoading(true);
      try {
        const res = await fetch(`/api/github/status?repos=${encodeURIComponent(fullNames)}`);
        const data: StarsAndForks = await res.json();
        if (cancelled) return;
        if (data.rateLimitReset) {
          setRateLimited(true);
        }
        setRepoStatuses(data.statuses ?? {});
      } catch {
        // Silent fail -- buttons will show default unstarred/unforked state
      } finally {
        if (!cancelled) setStatusLoading(false);
      }
    }
    fetchStatuses();
    return () => {
      cancelled = true;
    };
  }, [forYou, explore, loading]);

  const handleRateLimitHit = useCallback((resetTimestamp: number) => {
    setRateLimited(true);
    const resetDate = new Date(resetTimestamp * 1000);
    const minutes = Math.max(1, Math.ceil((resetDate.getTime() - Date.now()) / 60000));
    showToast({ type: "warning", message: `GitHub rate limit reached. Try again in ${minutes} minutes.` });
  }, [showToast]);

  const handleTimeWindowChange = useCallback((tw: TimeWindow) => {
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
            body: JSON.stringify({ repoFullName } satisfies RecommendedRepo),
          });
          fetchTrending(timeWindow, language);
        }
      }
    });
  }, [showToast, timeWindow, language, fetchTrending]);

  const handleCardClick = useCallback((repo: RepoCardData) => {
    trackRepoView(repo.fullName);
    setSelectedRepo(repo);
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-6 bg-card rounded-xl border border-chart-1/20 shadow-[var(--glow-muted)]">
        <RefreshCw className="w-12 h-12 text-chart-1 animate-spin" style={{ filter: "drop-shadow(0 0 10px rgba(255,140,0,0.5))" }} />
        <div className="text-center">
          <h3 className="text-lg font-medium text-foreground mb-2">Analyzing your interests...</h3>
          <p className="text-sm text-muted-foreground max-w-sm">
            Reviewing your existing repositories and matching them against the top trending projects on GitHub right now. This usually takes 10-15 seconds.
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 bg-card rounded-xl border border-red-500/30">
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
          <div className="flex items-center gap-3">
            <TrendingFilters
              timeWindow={timeWindow}
              language={language}
              languages={availableLanguages}
              onTimeWindowChange={handleTimeWindowChange}
              onLanguageChange={handleLanguageChange}
            />
            {/* Personalized / All Trending toggle */}
            <div className="flex items-center rounded-lg border border-primary/20 overflow-hidden">
              <button
                onClick={() => { setSortMode('personalized'); }}
                aria-pressed={sortMode === 'personalized'}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors ${
                  sortMode === 'personalized'
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground hover:bg-foreground/5'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                Personalized
              </button>
              <button
                onClick={() => { setSortMode('trending'); }}
                aria-pressed={sortMode === 'trending'}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors border-l border-primary/20 ${
                  sortMode === 'trending'
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground hover:bg-foreground/5'
                }`}
              >
                <TrendingUp className="w-3 h-3" />
                All Trending
              </button>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <SortDropdown value={sortPreference} onChange={setSortPreference} />
            <TrendingRefresh
              lastRefreshedAt={meta?.refreshedAt || meta?.cachedAt || null}
              onRefresh={async () => { await fetchTrending(timeWindow, language, true); }}
            />
          </div>
        </div>

        {/* Source Badge */}
        {meta && (
          <span className="text-[10px] text-muted-foreground">
            {meta.source === 'ai-agent'
              ? `Ranked by ${formatModelLabel(meta.model ?? undefined)}`
              : `Ranked by relevance${meta.aiUnavailable ? `: ${meta.aiUnavailable}` : ''}`}
          </span>
        )}

        {/* "Recommended for You" Section */}
        <section>
          <h2 className="text-sm text-muted-foreground flex items-center gap-2 mb-4">
            <Sparkles className="w-4 h-4 text-chart-1" />
            Recommended for You
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-chart-1/10 text-chart-1 border border-chart-1/20">{forYou.length}</span>
          </h2>
          {forYou.length === 0 ? (
            <div className="bg-card rounded-xl border border-chart-1/20 py-16 text-center">
              <Sparkles className="w-10 h-10 text-chart-1 mx-auto mb-4" style={{ filter: "drop-shadow(0 0 15px rgba(255,140,0,0.4))" }} />
              <h3 className="text-foreground font-medium mb-2">No personalized recommendations yet</h3>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">Star and fork some repos to help the AI learn your interests. Check out what&apos;s trending below.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5">
              {sortedForYou.map(({ repo, card: cardData }) => {
                return (
                  <div key={repo.githubId} className="relative group rounded-xl border border-primary/30 overflow-hidden hover:border-primary/60 hover:shadow-[var(--glow-muted)] transition-[border-color,box-shadow] duration-300">
                    <DismissButton repoFullName={repo.fullName} onDismiss={handleDismiss} />

                    {/* AI Explanation Header */}
                    <div className="bg-chart-1/5 px-5 py-4 flex gap-4">
                      <Sparkles className="w-6 h-6 text-chart-1 shrink-0 mt-0.5" style={{ filter: "drop-shadow(0 0 8px rgba(255,140,0,0.6))" }} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <h4 className="text-xs font-bold text-chart-1 uppercase tracking-wider">{meta?.source === 'ai-agent' ? `Why ${formatModelLabel(meta.model ?? undefined)} Recommends This` : 'Why This Is Recommended'}</h4>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 font-medium whitespace-nowrap">
                            <Zap className="w-2.5 h-2.5 inline mr-0.5" />
                            {repo.whyTrending}
                          </span>
                          {sortMode === 'personalized' && repo.personalScore > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-chart-4/10 text-chart-4 border border-chart-4/20 font-bold">
                              {repo.personalScore}/10
                            </span>
                          )}
                        </div>
                        <p className="text-foreground text-sm leading-relaxed">{repo.reason}</p>
                      </div>
                    </div>

                    <DraggableRepoCard repo={cardData} source="trending" onViewerOpen={handleCardClick} className="block group relative overflow-hidden cursor-pointer" />

                    {/* Action Buttons + Feedback */}
                    <div role="presentation" onClick={(e) => e.stopPropagation()} className="flex items-center justify-between px-5 py-3 border-t border-primary/10 rounded-b-xl bg-card">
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
                        <a
                          href={repo.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-md hover:bg-accent text-muted-foreground hover:text-primary transition-colors"
                          title="Open on GitHub"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      </div>
                      <FeedbackButtons repoFullName={repo.fullName} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 48px gap between sections */}
        <div className="h-12" />

        {/* "Trending on GitHub" Section */}
        <section>
          <h2 className="text-sm text-muted-foreground flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-primary" />
            Trending on GitHub
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">{explore.length}</span>
          </h2>
          {trendingRateLimit !== null ? (
            <RateLimitNotice
              resetAt={trendingRateLimit}
              onRetry={() => fetchTrending(timeWindow, language, true)}
              variant="trending"
            />
          ) : explore.length === 0 ? (
            <div className="bg-card rounded-xl border border-gray-700/50 py-16 text-center">
              <AlertCircle className="w-10 h-10 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-foreground font-medium mb-2">No trending repos found</h3>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">GitHub&apos;s trending data is temporarily unavailable. Try refreshing in a few minutes.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5">
              {sortedExplore.map(({ repo, card: cardData }) => {
                return (
                  <div key={repo.githubId} className="relative group rounded-xl border border-primary/30 overflow-hidden hover:border-primary/60 hover:shadow-[var(--glow-muted)] transition-[border-color,box-shadow] duration-300">
                    <DismissButton repoFullName={repo.fullName} onDismiss={handleDismiss} />

                    {/* Why Trending Tag */}
                    <div className="px-5 py-2.5 border-b border-primary/10 bg-primary/[3%] flex items-center gap-2">
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 font-medium whitespace-nowrap">
                        <Zap className="w-2.5 h-2.5 inline mr-0.5" />
                        {repo.whyTrending}
                      </span>
                    </div>

                    <DraggableRepoCard repo={cardData} source="trending" onViewerOpen={handleCardClick} className="block group relative overflow-hidden h-full cursor-pointer" />

                    {/* Action Buttons */}
                    <div role="presentation" onClick={(e) => e.stopPropagation()} className="flex items-center gap-2 px-5 py-3 border-t border-primary/10 rounded-b-xl bg-card">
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
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-md hover:bg-accent text-muted-foreground hover:text-primary transition-colors"
                        title="Open on GitHub"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {selectedRepo && <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />}
    </>
  );
}
