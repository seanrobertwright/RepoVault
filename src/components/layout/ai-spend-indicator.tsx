"use client";

import { useEffect, useState } from "react";
import type { Spend } from "@/generated/api-types";

/** What `GET /api/ai/spend` answers: the user's own spend in the last day, and their limit. */
type SpendData = Spend;

/**
 * AISpendIndicator — sidebar-footer indicator showing rolling-24h AI spend vs
 * the user's daily cap. Polls `/api/ai/spend` on mount + every 30 seconds.
 * Renders "AI: $X.XX/$Y.YY" with muted styling by default and a red tint when
 * the cap has been reached (classifier paused).
 */
export function AISpendIndicator() {
  const [data, setData] = useState<SpendData | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/ai/spend", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as SpendData;
        if (!cancelled) {
          setData(json);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    }
    load();
    const interval = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  if (error || !data) {
    return (
      <div className="px-2.5 py-1 rounded-full border border-border/50 bg-muted/20 text-xs text-muted-foreground/70">
        AI: --
      </div>
    );
  }
  const blocked = data.spendCents >= data.capCents;
  const spend = (data.spendCents / 100).toFixed(2);
  const cap = (data.capCents / 100).toFixed(2);
  return (
    <div
      className={`px-2.5 py-1 rounded-full border text-xs transition-colors ${
        blocked
          ? "bg-red-500/10 border-red-500/30 text-red-400"
          : "bg-primary/5 border-primary/20 text-muted-foreground"
      }`}
      title={
        blocked
          ? `AI cap reached — classifier paused until ${new Date(data.resumesAt).toLocaleTimeString()}`
          : `Rolling 24h AI spend`
      }
    >
      AI: ${spend}/${cap}
    </div>
  );
}
