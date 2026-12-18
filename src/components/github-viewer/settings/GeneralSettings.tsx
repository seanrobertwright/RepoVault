"use client";

import { useState, useEffect } from "react";
import { Settings, Save, Loader2 } from "lucide-react";
import { useTimer } from "@/hooks/use-timer";
import type { ErrorBody, GitHubJson, RepoSettingsChange } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";

interface GeneralSettingsProps {
  owner: string;
  name: string;
}

interface RepoSettings {
  name: string;
  description: string;
  homepage: string;
  private: boolean;
  has_issues: boolean;
  has_projects: boolean;
  has_wiki: boolean;
  default_branch: string;
  allow_squash_merge: boolean;
  allow_merge_commit: boolean;
  allow_rebase_merge: boolean;
  delete_branch_on_merge: boolean;
}

export function GeneralSettings({ owner, name }: GeneralSettingsProps) {
  const [settings, setSettings] = useState<RepoSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const startSuccessTimer = useTimer();

  useEffect(() => {
    let cancelled = false;
    async function fetchSettings() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/github/repos/settings?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
          { credentials: "include" }
        );
        if (!res.ok) {
          const data: Partial<ErrorBody> = await res.json().catch(() => ({}));
          if (!cancelled) setError(data.error || `Error ${res.status}`);
          return;
        }
        const answer: GitHubJson = await res.json();
        const data = fromGitHub<RepoSettings>(answer);
        if (cancelled) return;
        setSettings({
          name: data.name,
          description: data.description || "",
          homepage: data.homepage || "",
          private: data.private,
          has_issues: data.has_issues,
          has_projects: data.has_projects,
          has_wiki: data.has_wiki,
          default_branch: data.default_branch,
          allow_squash_merge: data.allow_squash_merge,
          allow_merge_commit: data.allow_merge_commit,
          allow_rebase_merge: data.allow_rebase_merge,
          delete_branch_on_merge: data.delete_branch_on_merge,
        });
      } catch {
        if (!cancelled) setError("Failed to load settings");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchSettings();
    return () => {
      cancelled = true;
    };
  }, [owner, name]);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await fetch("/api/github/repos/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ owner, repo: name, ...settings } satisfies RepoSettingsChange),
      });
      if (!res.ok) {
        const data: Partial<ErrorBody> = await res.json().catch(() => ({}));
        setError(data.error || `Error ${res.status}`);
        return;
      }
      setSuccess(true);
      startSuccessTimer(() => setSuccess(false), 3000);
    } catch {
      setError("Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-2 py-2">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-10 bg-card rounded-lg animate-pulse"
            style={{ animationDelay: `${i * 0.05}s` }}
          />
        ))}
      </div>
    );
  }

  if (error && !settings) {
    return (
      <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-3 text-sm text-destructive">
        {error}
      </div>
    );
  }

  if (!settings) return null;

  const update = (key: keyof RepoSettings, value: string | boolean) => {
    setSettings((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 mb-1">
        <Settings className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-bold text-foreground">General</span>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-2 text-xs text-destructive">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-2 text-xs text-green-500">
          Settings saved successfully
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Repository Name</span>
        <input
          type="text"
          value={settings.name}
          onChange={(e) => update("name", e.target.value)}
          className="px-3 py-2 rounded-lg bg-card/50 border border-destructive/10 text-sm text-foreground focus:outline-none focus:border-primary/40"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Description</span>
        <textarea
          value={settings.description}
          onChange={(e) => update("description", e.target.value)}
          rows={2}
          className="px-3 py-2 rounded-lg bg-card/50 border border-destructive/10 text-sm text-foreground focus:outline-none focus:border-primary/40 resize-none"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Homepage URL</span>
        <input
          type="text"
          value={settings.homepage}
          onChange={(e) => update("homepage", e.target.value)}
          placeholder="https://example.com"
          className="px-3 py-2 rounded-lg bg-card/50 border border-destructive/10 text-sm text-foreground focus:outline-none focus:border-primary/40"
        />
      </label>

      <div className="flex flex-col gap-2 mt-1">
        <span className="text-xs text-muted-foreground font-medium">Visibility</span>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.private}
            onChange={(e) => update("private", e.target.checked)}
            className="rounded"
          />
          <span className="text-sm text-foreground">Private repository</span>
        </label>
      </div>

      <div className="flex flex-col gap-2 mt-1">
        <span className="text-xs text-muted-foreground font-medium">Features</span>
        {(
          [
            ["has_issues", "Issues"],
            ["has_projects", "Projects"],
            ["has_wiki", "Wiki"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings[key]}
              onChange={(e) => update(key, e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-foreground">{label}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-col gap-2 mt-1">
        <span className="text-xs text-muted-foreground font-medium">Merge Settings</span>
        {(
          [
            ["allow_merge_commit", "Allow merge commits"],
            ["allow_squash_merge", "Allow squash merging"],
            ["allow_rebase_merge", "Allow rebase merging"],
            ["delete_branch_on_merge", "Auto-delete head branches"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings[key]}
              onChange={(e) => update(key, e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-foreground">{label}</span>
          </label>
        ))}
      </div>

      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center justify-center gap-2 mt-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
      >
        {saving ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Save className="w-4 h-4" />
        )}
        {saving ? "Saving..." : "Save Changes"}
      </button>
    </div>
  );
}
