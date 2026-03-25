"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { CheckCircle2, AlertCircle, Loader2, Brain, Zap, Palette, RefreshCw, Check, TrendingUp, Compass } from "lucide-react";
import { ThemeSwitcherFull } from "@/components/layout/theme-switcher";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export function SettingsClient() {
  const [aiStatus, setAiStatus] = useState<{
    checking: boolean;
    provider: string;
    model: string;
    isConfigured: boolean;
    connected: boolean | null;
    error: string | null;
  }>({
    checking: true,
    provider: "none",
    model: "",
    isConfigured: false,
    connected: null,
    error: null,
  });
  const [testing, setTesting] = useState(false);

  // Check AI provider status on load
  useEffect(() => {
    async function checkAI() {
      try {
        const res = await fetch("/api/settings/ai");
        if (res.ok) {
          const data = await res.json();
          setAiStatus({
            checking: false,
            provider: data.provider || "none",
            model: data.model || "",
            isConfigured: data.isConfigured || false,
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
        }),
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

  const PROVIDER_LABELS: Record<string, string> = {
    none: "Disabled",
    "claude-cli": "Claude Code CLI",
    "codex-cli": "Codex CLI (OpenAI)",
    "gemini-cli": "Gemini CLI",
    anthropic: "Claude (API Key)",
    "github-copilot": "GitHub Copilot",
    "openai-compat": "OpenAI-compatible",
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
                    Connected to {PROVIDER_LABELS[aiStatus.provider] || aiStatus.provider}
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
                    {PROVIDER_LABELS[aiStatus.provider] || aiStatus.provider} configured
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

      {/* GitHub Sync Section */}
      <GitHubSyncCard />

      {/* Trending Repos Section */}
      <TrendingRepoCountCard />

      {/* Scout Min Repos Section */}
      <ScoutMinReposCard />
    </div>
  );
}

const SYNC_INTERVALS = [
  { label: "1 hour", value: 3600000 },
  { label: "6 hours", value: 21600000 },
  { label: "1 day", value: 86400000 },
  { label: "3 days", value: 259200000 },
  { label: "7 days", value: 604800000 },
  { label: "Never", value: 0 },
];

function formatTimeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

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
          const data = await res.json();
          setSyncInterval(data.syncInterval);
          setLastSyncedAt(data.lastSyncedAt);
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
        body: JSON.stringify({ syncInterval: newValue }),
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
            <p className="text-sm text-muted-foreground">
              {lastSyncedAt
                ? `Last synced: ${formatTimeAgo(new Date(lastSyncedAt))}`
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

function TrendingRepoCountCard() {
  const [trendingRepoCount, setTrendingRepoCount] = useState<number>(10);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch("/api/settings/sync");
        if (res.ok) {
          const data = await res.json();
          setTrendingRepoCount(data.trendingRepoCount ?? 10);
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
    setTrendingRepoCount(newValue);
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trendingRepoCount: newValue }),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      }
    } catch {
      setTrendingRepoCount(trendingRepoCount);
    } finally {
      setSaving(false);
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
            <CardDescription>Configure how many trending repos to display</CardDescription>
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
              <label htmlFor="trending-count" className="text-sm font-medium text-foreground whitespace-nowrap">
                Trending Repos to Display
              </label>
              <select
                id="trending-count"
                value={trendingRepoCount}
                onChange={(e) => handleChange(Number(e.target.value))}
                disabled={saving}
                className="flex-1 max-w-[200px] px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
              >
                {TRENDING_COUNT_OPTIONS.map((opt) => (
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
              Controls how many repos appear in the Explore section of the Trending page.
            </p>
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
          const data = await res.json();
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
        body: JSON.stringify({ scoutMinRepos: newValue }),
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
