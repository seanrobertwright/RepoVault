"use client";

import { useState, useEffect } from "react";
import { Link } from "@/shell/link";
import { CheckCircle2, AlertCircle, Loader2, Brain, Zap, Palette, RefreshCw, Check, TrendingUp, Compass, Shield, Tags, GitFork, Clock, Server } from "lucide-react";
import { ThemeSwitcherFull } from "@/components/layout/theme-switcher";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { TagCreator } from "@/components/tags/tag-creator";
import type {
  AiSettingsView,
  ProviderDescriptor,
  Question,
  SettingsChange,
  TagWithCount,
  UserSettings,
} from "@/generated/api-types";
import { AIFeaturesCard } from "./ai-features-card";
import { NotificationsCard } from "./notifications-card";
import { timeAgo } from "@/lib/format";

export function SettingsClient() {
  const [aiStatus, setAiStatus] = useState<{
    checking: boolean;
    provider: string;
    model: string;
    isConfigured: boolean;
    providers: ProviderDescriptor[];
    connected: boolean | null;
    error: string | null;
  }>({
    checking: true,
    provider: "none",
    model: "",
    isConfigured: false,
    providers: [],
    connected: null,
    error: null,
  });
  const providerLabel =
    aiStatus.providers.find(({ id }) => id === aiStatus.provider)?.label ?? aiStatus.provider;
  const [testing, setTesting] = useState(false);

  // Check AI provider status on load
  useEffect(() => {
    async function checkAI() {
      try {
        const res = await fetch("/api/settings/ai");
        if (res.ok) {
          const data = (await res.json()) as AiSettingsView;
          setAiStatus({
            checking: false,
            provider: data.provider || "none",
            model: data.model || "",
            isConfigured: data.isConfigured,
            providers: data.availableProviders,
            connected: null,
            error: null,
          });
        } else {
          setAiStatus((s) => ({ ...s, checking: false }));
        }
      } catch {
        setAiStatus((s) => ({ ...s, checking: false }));
      }
    }
    checkAI();
  }, []);

  const handleTestConnection = async () => {
    setTesting(true);
    setAiStatus((s) => ({ ...s, connected: null, error: null }));
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feature: "connectionTest",
          messages: [{ role: "user", content: "Respond with only the word: connected" }],
          options: { maxTokens: 10, temperature: 0 },
        } satisfies Question),
      });
      if (res.ok) {
        setAiStatus((s) => ({ ...s, connected: true, error: null }));
      } else {
        const data = await res.json().catch(() => ({ error: "Connection failed" }));
        // Extract a human-readable message from potentially nested error JSON
        let errorMsg = data.error || "Connection failed";
        if (errorMsg.length > 120) {
          // Try to extract just the message field from JSON error blobs
          const msgMatch = errorMsg.match(/"message"\s*:\s*"([^"]+)"/);
          errorMsg = msgMatch ? msgMatch[1] : errorMsg.slice(0, 120) + "...";
        }
        setAiStatus((s) => ({ ...s, connected: false, error: errorMsg }));
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Connection failed";
      const errorMsg = raw.length > 120 ? raw.slice(0, 120) + "..." : raw;
      setAiStatus((s) => ({
        ...s,
        connected: false,
        error: errorMsg,
      }));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      {/* Theme Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Palette className="w-5 h-5 text-primary" />
            </div>
            <div>
              <CardTitle>Theme</CardTitle>
              <CardDescription>Choose a color theme for your dashboard</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <ThemeSwitcherFull />
        </CardContent>
      </Card>

      {/* AI Provider Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Brain className="w-5 h-5 text-primary" />
            </div>
            <div>
              <CardTitle>AI Provider</CardTitle>
              <CardDescription>Configure AI-powered features for your repos</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {aiStatus.checking ? (
            <div className="flex items-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Checking AI configuration...
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Current Provider Status */}
              <div className={`flex items-start gap-2 p-3 rounded-lg text-sm break-words overflow-hidden ${
                !aiStatus.isConfigured
                  ? "bg-yellow-500/10 border border-yellow-500/20 text-yellow-400"
                  : aiStatus.connected === true
                    ? "bg-green-500/10 border border-green-500/20 text-green-400"
                    : aiStatus.connected === false
                      ? "bg-red-500/10 border border-red-500/20 text-red-400"
                      : "bg-blue-500/10 border border-blue-500/20 text-blue-400"
              }`}>
                {!aiStatus.isConfigured ? (
                  <>
                    <AlertCircle className="w-4 h-4" />
                    No AI provider configured — AI features are disabled
                  </>
                ) : aiStatus.connected === true ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Connected to {providerLabel}
                    {aiStatus.model && ` (${aiStatus.model})`}
                  </>
                ) : aiStatus.connected === false ? (
                  <>
                    <AlertCircle className="w-4 h-4" />
                    Connection failed: {aiStatus.error}
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4" />
                    {providerLabel} configured
                    {aiStatus.model && ` (${aiStatus.model})`}
                    {" — click Test Connection to verify"}
                  </>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3">
                <Link
                  href="/settings/ai"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-all"
                >
                  <Brain className="w-4 h-4" />
                  {aiStatus.isConfigured ? "Change Provider" : "Configure Provider"}
                </Link>
                {aiStatus.isConfigured && (
                  <button
                    onClick={handleTestConnection}
                    disabled={testing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-all disabled:opacity-50"
                  >
                    {testing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Zap className="w-4 h-4" />
                    )}
                    {testing ? "Testing..." : "Test Connection"}
                  </button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Instance Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="w-5 h-5" aria-hidden="true" />
            Instance
          </CardTitle>
          <CardDescription>
            Web search, AI command-line tools, Langfuse and who may sign in, for everyone who uses this installation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/settings/instance"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-all"
          >
            Instance settings
          </Link>
        </CardContent>
      </Card>

      {/* AI Features Section (toggle + daily spend cap + live spend bar) */}
      <AIFeaturesCardLoader />

      {/* GitHub Sync Section */}
      <GitHubSyncCard />

      {/* Windows notifications, on desktop only */}
      <NotificationsCard />

      {/* Trending Repos Section */}
      <TrendingRepoCountCard />

      {/* Scout Min Repos Section */}
      <ScoutMinReposCard />

      {/* Security Reports Section */}
      <SecurityReportsCard />

      {/* Fork Freshness Section */}
      <ForkFreshnessCard />

      {/* Graph Staleness Section */}
      <GraphStalenessCard />

      {/* Tags Section */}
      <TagsCard />
    </div>
  );
}

/**
 * AIFeaturesCardLoader — fetches initial UserSettings (enableAiExplanations,
 * aiDailyCapCents) from /api/settings/sync and renders <AIFeaturesCard/>. Keeps
 * the page itself free of AI-specific data and matches the "each card
 * loads its own settings" pattern used by the other cards on this page.
 */
function AIFeaturesCardLoader() {
  const [initial, setInitial] = useState<{
    enableAiExplanations: boolean;
    aiDailyCapCents: number;
  } | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/settings/sync");
        if (res.ok) {
          const data: UserSettings = await res.json();
          setInitial({
            enableAiExplanations: data.enableAiExplanations ?? false,
            aiDailyCapCents: data.aiDailyCapCents ?? 500,
          });
        } else {
          setInitial({ enableAiExplanations: false, aiDailyCapCents: 500 });
        }
      } catch {
        setInitial({ enableAiExplanations: false, aiDailyCapCents: 500 });
      }
    }
    load();
  }, []);

  if (!initial) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>AI Features</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading AI settings...
          </div>
        </CardContent>
      </Card>
    );
  }

  return <AIFeaturesCard initialSettings={initial} />;
}

const SYNC_INTERVALS = [
  { label: "1 hour", value: 3600000 },
  { label: "6 hours", value: 21600000 },
  { label: "1 day", value: 86400000 },
  { label: "3 days", value: 259200000 },
  { label: "7 days", value: 604800000 },
  { label: "Never", value: 0 },
];

function GitHubSyncCard() {
  const [syncInterval, setSyncInterval] = useState<number>(86400000);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncLoading, setSyncLoading] = useState(true);
  const [syncSaving, setSyncSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    async function loadSyncSettings() {
      try {
        const res = await fetch("/api/settings/sync");
        if (res.ok) {
          const data: UserSettings = await res.json();
          setSyncInterval(data.syncInterval);
          setLastSyncedAt(data.lastSyncedAt ?? null);
        }
      } catch {
        // Silently fail -- defaults are fine
      } finally {
        setSyncLoading(false);
      }
    }
    loadSyncSettings();
  }, []);

  const handleIntervalChange = async (newValue: number) => {
    setSyncInterval(newValue);
    setSyncSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ syncInterval: newValue } satisfies SettingsChange),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      }
    } catch {
      // Revert on failure
      setSyncInterval(syncInterval);
    } finally {
      setSyncSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <RefreshCw className="w-5 h-5 text-primary" />
          </div>
          <div>
            <CardTitle>GitHub Sync</CardTitle>
            <CardDescription>Configure automatic data synchronization</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {syncLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading sync settings...
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <label htmlFor="sync-interval" className="text-sm font-medium text-foreground whitespace-nowrap">
                Sync every
              </label>
              <select
                id="sync-interval"
                value={syncInterval}
                onChange={(e) => handleIntervalChange(Number(e.target.value))}
                disabled={syncSaving}
                className="flex-1 max-w-[200px] px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
              >
                {SYNC_INTERVALS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {saved && (
                <span className="flex items-center gap-1 text-sm text-primary animate-in fade-in">
                  <Check className="w-4 h-4" />
                  Saved
                </span>
              )}
              {syncSaving && (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              )}
            </div>
            <p suppressHydrationWarning className="text-sm text-muted-foreground">
              {lastSyncedAt
                ? `Last synced: ${timeAgo(new Date(lastSyncedAt))}`
                : "Never synced"}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const TRENDING_COUNT_OPTIONS = [
  { label: "5", value: 5 },
  { label: "10", value: 10 },
  { label: "15", value: 15 },
  { label: "20", value: 20 },
  { label: "30+", value: 100 },
];

const RECOMMENDED_COUNT_OPTIONS = [
  { label: "5", value: 5 },
  { label: "10", value: 10 },
  { label: "15", value: 15 },
  { label: "20", value: 20 },
  { label: "30", value: 30 },
];

function TrendingRepoCountCard() {
  const [trendingRepoCount, setTrendingRepoCount] = useState<number>(10);
  const [recommendedRepoCount, setRecommendedRepoCount] = useState<number>(10);
  const [loading, setLoading] = useState(true);
  const [savingTrending, setSavingTrending] = useState(false);
  const [savingRecommended, setSavingRecommended] = useState(false);
  const [savedTrending, setSavedTrending] = useState(false);
  const [savedRecommended, setSavedRecommended] = useState(false);

  useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch("/api/settings/sync");
        if (res.ok) {
          const data: UserSettings = await res.json();
          setTrendingRepoCount(data.trendingRepoCount ?? 10);
          setRecommendedRepoCount(data.recommendedRepoCount ?? 10);
        }
      } catch {
        // Defaults are fine
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handleTrendingChange = async (newValue: number) => {
    setTrendingRepoCount(newValue);
    setSavingTrending(true);
    setSavedTrending(false);
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trendingRepoCount: newValue } satisfies SettingsChange),
      });
      if (res.ok) {
        setSavedTrending(true);
        setTimeout(() => setSavedTrending(false), 2000);
      }
    } catch {
      setTrendingRepoCount(trendingRepoCount);
    } finally {
      setSavingTrending(false);
    }
  };

  const handleRecommendedChange = async (newValue: number) => {
    setRecommendedRepoCount(newValue);
    setSavingRecommended(true);
    setSavedRecommended(false);
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recommendedRepoCount: newValue } satisfies SettingsChange),
      });
      if (res.ok) {
        setSavedRecommended(true);
        setTimeout(() => setSavedRecommended(false), 2000);
      }
    } catch {
      setRecommendedRepoCount(recommendedRepoCount);
    } finally {
      setSavingRecommended(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <TrendingUp className="w-5 h-5 text-primary" />
          </div>
          <div>
            <CardTitle>Trending Repos</CardTitle>
            <CardDescription>Configure how many trending and recommended repos to display</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading settings...
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-4">
                <label htmlFor="trending-count" className="text-sm font-medium text-foreground whitespace-nowrap">
                  Trending Repos to Display
                </label>
                <select
                  id="trending-count"
                  value={trendingRepoCount}
                  onChange={(e) => handleTrendingChange(Number(e.target.value))}
                  disabled={savingTrending}
                  className="flex-1 max-w-[200px] px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
                >
                  {TRENDING_COUNT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {savedTrending && (
                  <span className="flex items-center gap-1 text-sm text-primary animate-in fade-in">
                    <Check className="w-4 h-4" />
                    Saved
                  </span>
                )}
                {savingTrending && (
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Controls how many repos appear in the Explore section of the Trending page.
              </p>
            </div>

            <div className="border-t border-border" />

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-4">
                <label htmlFor="recommended-count" className="text-sm font-medium text-foreground whitespace-nowrap">
                  Recommended Repos to Display
                </label>
                <select
                  id="recommended-count"
                  value={recommendedRepoCount}
                  onChange={(e) => handleRecommendedChange(Number(e.target.value))}
                  disabled={savingRecommended}
                  className="flex-1 max-w-[200px] px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
                >
                  {RECOMMENDED_COUNT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {savedRecommended && (
                  <span className="flex items-center gap-1 text-sm text-primary animate-in fade-in">
                    <Check className="w-4 h-4" />
                    Saved
                  </span>
                )}
                {savingRecommended && (
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Controls how many repos appear in the Recommended for You section of the Trending page.
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const STALENESS_OPTIONS = [
  { label: "7 days", value: 7 },
  { label: "14 days", value: 14 },
  { label: "30 days", value: 30 },
  { label: "60 days", value: 60 },
  { label: "90 days", value: 90 },
];

const PRESET_OPTIONS = [
  { label: "Quick Scan", value: "quick" },
  { label: "Full Scan", value: "full" },
];

function SecurityReportsCard() {
  const [securityStalenessDays, setSecurityStalenessDays] = useState<number>(30);
  const [securityDefaultPreset, setSecurityDefaultPreset] = useState<string>("full");
  const [loading, setLoading] = useState(true);
  const [savingStaleness, setSavingStaleness] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [savedStaleness, setSavedStaleness] = useState(false);
  const [savedPreset, setSavedPreset] = useState(false);

  useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch("/api/settings/sync");
        if (res.ok) {
          const data: UserSettings = await res.json();
          setSecurityStalenessDays(data.securityStalenessDays ?? 30);
          setSecurityDefaultPreset(data.securityDefaultPreset ?? "full");
        }
      } catch {
        // Defaults are fine
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handleStalenessChange = async (newValue: number) => {
    setSecurityStalenessDays(newValue);
    setSavingStaleness(true);
    setSavedStaleness(false);
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ securityStalenessDays: newValue } satisfies SettingsChange),
      });
      if (res.ok) {
        setSavedStaleness(true);
        setTimeout(() => setSavedStaleness(false), 2000);
      }
    } catch {
      setSecurityStalenessDays(securityStalenessDays);
    } finally {
      setSavingStaleness(false);
    }
  };

  const handlePresetChange = async (newValue: string) => {
    setSecurityDefaultPreset(newValue);
    setSavingPreset(true);
    setSavedPreset(false);
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ securityDefaultPreset: newValue } satisfies SettingsChange),
      });
      if (res.ok) {
        setSavedPreset(true);
        setTimeout(() => setSavedPreset(false), 2000);
      }
    } catch {
      setSecurityDefaultPreset(securityDefaultPreset);
    } finally {
      setSavingPreset(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Shield className="w-5 h-5 text-primary" />
          </div>
          <div>
            <CardTitle>Security Reports</CardTitle>
            <CardDescription>Configure security scan defaults</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading settings...
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-4">
                <label htmlFor="staleness-days" className="text-sm font-medium text-foreground whitespace-nowrap">
                  Staleness Threshold
                </label>
                <select
                  id="staleness-days"
                  value={securityStalenessDays}
                  onChange={(e) => handleStalenessChange(Number(e.target.value))}
                  disabled={savingStaleness}
                  className="flex-1 max-w-[200px] px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
                >
                  {STALENESS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {savedStaleness && (
                  <span className="flex items-center gap-1 text-sm text-primary animate-in fade-in">
                    <Check className="w-4 h-4" />
                    Saved
                  </span>
                )}
                {savingStaleness && (
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Reports older than this threshold are marked as stale and recommended for re-scan.
              </p>
            </div>

            <div className="border-t border-border" />

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-4">
                <label htmlFor="default-preset" className="text-sm font-medium text-foreground whitespace-nowrap">
                  Default Scan Preset
                </label>
                <select
                  id="default-preset"
                  value={securityDefaultPreset}
                  onChange={(e) => handlePresetChange(e.target.value)}
                  disabled={savingPreset}
                  className="flex-1 max-w-[200px] px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
                >
                  {PRESET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {savedPreset && (
                  <span className="flex items-center gap-1 text-sm text-primary animate-in fade-in">
                    <Check className="w-4 h-4" />
                    Saved
                  </span>
                )}
                {savingPreset && (
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                The default scan preset used when creating new security reports.
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const SCOUT_MIN_REPOS_OPTIONS = [
  { label: "3", value: 3 },
  { label: "5", value: 5 },
  { label: "10", value: 10 },
  { label: "15", value: 15 },
  { label: "20", value: 20 },
];

function ScoutMinReposCard() {
  const [scoutMinRepos, setScoutMinRepos] = useState<number>(5);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch("/api/settings/sync");
        if (res.ok) {
          const data: UserSettings = await res.json();
          setScoutMinRepos(data.scoutMinRepos ?? 5);
        }
      } catch {
        // Defaults are fine
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handleChange = async (newValue: number) => {
    setScoutMinRepos(newValue);
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scoutMinRepos: newValue } satisfies SettingsChange),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      }
    } catch {
      setScoutMinRepos(scoutMinRepos);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Compass className="w-5 h-5 text-primary" />
          </div>
          <div>
            <CardTitle>Scout Results</CardTitle>
            <CardDescription>Minimum number of repos Scout should return per query</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading settings...
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <label htmlFor="scout-min-repos" className="text-sm font-medium text-foreground whitespace-nowrap">
                Minimum Scout Results
              </label>
              <select
                id="scout-min-repos"
                value={scoutMinRepos}
                onChange={(e) => handleChange(Number(e.target.value))}
                disabled={saving}
                className="flex-1 max-w-[200px] px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
              >
                {SCOUT_MIN_REPOS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {saved && (
                <span className="flex items-center gap-1 text-sm text-primary animate-in fade-in">
                  <Check className="w-4 h-4" />
                  Saved
                </span>
              )}
              {saving && (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Scout will ensure at least this many repo recommendations are returned in each response.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

type Tag = Pick<TagWithCount, "id" | "name" | "color" | "repoCount">;

function TagsCard() {
  const [tags, setTags] = useState<Tag[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadTags() {
      try {
        const res = await fetch("/api/tags");
        if (res.ok) {
          const data: TagWithCount[] = await res.json();
          setTags(data.map((t) => ({
            id: t.id,
            name: t.name,
            color: t.color,
            repoCount: t.repoCount,
          })));
        }
      } catch {
        // Defaults are fine
      } finally {
        setLoading(false);
      }
    }
    loadTags();
  }, []);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Tags className="w-5 h-5 text-primary" />
          </div>
          <div>
            <CardTitle>Tags</CardTitle>
            <CardDescription>Create and manage tags for organizing your repositories</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading tags...
          </div>
        ) : tags ? (
          <TagCreator initialTags={tags} />
        ) : (
          <p className="text-sm text-muted-foreground">Failed to load tags.</p>
        )}
      </CardContent>
    </Card>
  );
}

const FORK_THRESHOLD_OPTIONS = [
  { label: "5 commits", value: 5 },
  { label: "10 commits", value: 10 },
  { label: "20 commits", value: 20 },
  { label: "50 commits", value: 50 },
];

function ForkFreshnessCard() {
  const [threshold, setThreshold] = useState<number>(10);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch("/api/settings/sync");
        if (res.ok) {
          const data: UserSettings = await res.json();
          setThreshold(data.forkStalenessThreshold ?? 10);
        }
      } catch {
        // Defaults are fine
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handleChange = async (newValue: number) => {
    setThreshold(newValue);
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forkStalenessThreshold: newValue } satisfies SettingsChange),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      }
    } catch {
      setThreshold(threshold);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <GitFork className="w-5 h-5 text-primary" />
          </div>
          <div>
            <CardTitle>Fork Freshness</CardTitle>
            <CardDescription>Configure when forked repos are flagged as stale</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading settings...
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <label htmlFor="fork-threshold" className="text-sm font-medium text-foreground whitespace-nowrap">
                Staleness Threshold
              </label>
              <select
                id="fork-threshold"
                value={threshold}
                onChange={(e) => handleChange(Number(e.target.value))}
                disabled={saving}
                className="flex-1 max-w-[200px] px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
              >
                {FORK_THRESHOLD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {saved && (
                <span className="flex items-center gap-1 text-sm text-primary animate-in fade-in">
                  <Check className="w-4 h-4" />
                  Saved
                </span>
              )}
              {saving && (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Forks that are this many commits behind upstream will be flagged with a warning icon.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const GRAPH_STALENESS_OPTIONS = [
  { label: "1 minute", value: 60000 },
  { label: "5 minutes", value: 300000 },
  { label: "15 minutes", value: 900000 },
  { label: "1 hour", value: 3600000 },
  { label: "Never", value: 0 },
];

function GraphStalenessCard() {
  const [staleness, setStaleness] = useState<number>(300000);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch("/api/settings/sync");
        if (res.ok) {
          const data: UserSettings = await res.json();
          setStaleness(data.graphStalenessMs ?? 300000);
        }
      } catch {
        // Defaults are fine
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handleChange = async (newValue: number) => {
    const previous = staleness;
    setStaleness(newValue);
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ graphStalenessMs: newValue } satisfies SettingsChange),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      } else {
        setStaleness(previous);
      }
    } catch {
      setStaleness(previous);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Clock className="w-5 h-5 text-primary" />
          </div>
          <div>
            <CardTitle>Graph Staleness</CardTitle>
            <CardDescription>Configure how long the commit graph stays fresh before a background refresh</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading settings...
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <label htmlFor="graph-staleness" className="text-sm font-medium text-foreground whitespace-nowrap">
                Refresh After
              </label>
              <select
                id="graph-staleness"
                value={staleness}
                onChange={(e) => handleChange(Number(e.target.value))}
                disabled={saving}
                className="flex-1 max-w-[200px] px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
              >
                {GRAPH_STALENESS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {saved && (
                <span className="flex items-center gap-1 text-sm text-primary animate-in fade-in">
                  <Check className="w-4 h-4" />
                  Saved
                </span>
              )}
              {saving && (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              When the commit graph is older than this, visiting the Graph tab triggers a background sync on your next visit. Choose <span className="font-medium text-foreground">Never</span> to disable auto-refresh entirely.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
