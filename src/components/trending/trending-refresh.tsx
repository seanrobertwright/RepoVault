"use client";

import { useState, useCallback } from "react";
import { RefreshCw, Clock } from "lucide-react";

interface TrendingRefreshProps {
  lastRefreshedAt: string | null;
  onRefresh: () => Promise<void>;
}

function timeAgoShort(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function TrendingRefresh({ lastRefreshedAt, onRefresh }: TrendingRefreshProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, onRefresh]);

  return (
    <div className="flex items-center gap-3">
      {lastRefreshedAt && (
        <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <Clock className="w-3 h-3" />
          Updated {timeAgoShort(lastRefreshedAt)}
        </span>
      )}
      <button
        onClick={handleRefresh}
        disabled={isRefreshing}
        className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-chart-1//10 text-chart-1 hover:bg-chart-1//20 rounded-lg transition-colors border border-chart-1/20 disabled:opacity-50"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
        {isRefreshing ? "Refreshing..." : "Refresh"}
      </button>
    </div>
  );
}
