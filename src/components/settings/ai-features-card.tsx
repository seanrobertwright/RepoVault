"use client";

import { useEffect, useState } from "react";
import { Sparkles, Check, AlertCircle, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import type { SettingsChange, Spend } from "@/generated/api-types";

interface Props {
  initialSettings: {
    enableAiExplanations: boolean;
    aiDailyCapCents: number;
  };
}

/** What `GET /api/ai/spend` answers: the user's own spend in the last day, and their limit. */
type SpendData = Spend;

/**
 * AIFeaturesCard — Settings card for opting into AI explanations and adjusting
 * the daily AI spend cap. Renders a live progress bar reading from
 * `/api/ai/spend` (same feed as the sidebar AISpendIndicator). Saves both
 * fields through the existing `/api/settings/sync` PUT endpoint.
 */
export function AIFeaturesCard({ initialSettings }: Props) {
  const [enableExplanations, setEnableExplanations] = useState(
    initialSettings.enableAiExplanations
  );
  const [capDollars, setCapDollars] = useState(
    (initialSettings.aiDailyCapCents / 100).toFixed(2)
  );
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [spend, setSpend] = useState<SpendData | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/ai/spend");
        if (!res.ok) return;
        const json = (await res.json()) as SpendData;
        if (!cancelled) setSpend(json);
      } catch {
        // silently ignore — indicator falls back to '--'
      }
    }
    load();
    const interval = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  async function save() {
    setSaving(true);
    setStatus("idle");
    const parsed = parseFloat(capDollars);
    const cents = Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
    try {
      const res = await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enableAiExplanations: enableExplanations,
          aiDailyCapCents: cents,
        } satisfies SettingsChange),
      });
      setStatus(res.ok ? "saved" : "error");
      if (res.ok) setTimeout(() => setStatus("idle"), 2000);
    } catch {
      setStatus("error");
    } finally {
      setSaving(false);
    }
  }

  const pct =
    spend && spend.capCents > 0
      ? Math.min(100, (spend.spendCents / spend.capCents) * 100)
      : 0;
  const blocked = spend ? spend.spendCents >= spend.capCents : false;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Sparkles className="w-5 h-5 text-primary" />
          </div>
          <div>
            <CardTitle>AI Features</CardTitle>
            <CardDescription>
              Enable AI-generated commit explanations and set a daily spend cap.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-5">
          {/* Toggle */}
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={enableExplanations}
                onChange={(e) => setEnableExplanations(e.target.checked)}
                className="size-4 accent-primary"
                aria-label="Enable AI Explanations"
              />
              <span className="text-sm font-medium text-foreground">
                Enable AI Explanations
              </span>
            </label>
            <p className="text-sm text-muted-foreground pl-7">
              Generate a one-line AI explanation per commit. Increases token
              usage roughly 3x.
            </p>
          </div>

          <div className="border-t border-border" />

          {/* Cap input */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-4">
              <label
                htmlFor="ai-daily-cap"
                className="text-sm font-medium text-foreground whitespace-nowrap"
              >
                Daily spend cap
              </label>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">$</span>
                <input
                  id="ai-daily-cap"
                  type="number"
                  min="0"
                  step="0.01"
                  value={capDollars}
                  onChange={(e) => setCapDollars(e.target.value)}
                  className="w-24 px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                />
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Classifier pauses when 24h spend hits this amount.
            </p>
          </div>

          <div className="border-t border-border" />

          {/* Live spend progress */}
          <div className="flex flex-col gap-2" aria-label="Current AI spend">
            <div className="flex items-center justify-between text-sm">
              <span className="text-foreground">Current spend (last 24h)</span>
              <span
                className={
                  blocked ? "text-red-400 font-medium" : "text-muted-foreground"
                }
              >
                {spend
                  ? `$${(spend.spendCents / 100).toFixed(2)} of $${(
                      spend.capCents / 100
                    ).toFixed(2)}`
                  : "—"}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className={`h-full transition-all ${
                  blocked ? "bg-red-500/70" : "bg-primary"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Save action */}
          <div className="flex items-center gap-3">
            <button
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-all disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {saving ? "Saving..." : "Save"}
            </button>
            {status === "saved" && (
              <span className="flex items-center gap-1 text-sm text-primary animate-in fade-in">
                <Check className="w-4 h-4" />
                Saved
              </span>
            )}
            {status === "error" && (
              <span className="flex items-center gap-1 text-sm text-red-400">
                <AlertCircle className="w-4 h-4" />
                Error saving
              </span>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
