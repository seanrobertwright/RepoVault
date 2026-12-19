"use client";

import { useState } from "react";
import { useRouter } from "@/shell/navigation";
import { DownloadCloud, Loader2 } from "lucide-react";
import { useDashboardStore } from "@/stores/dashboard-store";
import { errorMessage } from "@/lib/errors";
import type { ReleasesImported, ReposImported, SettingsChange } from "@/generated/api-types";

export function ImportButton() {
  const router = useRouter();
  const isSyncing = useDashboardStore((s) => s.isSyncing);
  const setIsSyncing = useDashboardStore((s) => s.setIsSyncing);
  const setLastSyncedAt = useDashboardStore((s) => s.setLastSyncedAt);
  const [status, setStatus] = useState<string | null>(null);

  const handleImport = async () => {
    setIsSyncing(true);
    setStatus("Importing your repos...");

    try {
      // Import owned repos
      let res = await fetch("/api/import/owned", { method: "POST" });
      if (!res.ok) throw new Error("Failed to import owned repos");
      const ownedData: ReposImported = await res.json();

      setStatus("Importing stars...");

      // Import stars
      res = await fetch("/api/import/stars", { method: "POST" });
      if (!res.ok) throw new Error("Failed to import stars");
      const data: ReposImported = await res.json();

      setStatus(`Importing forks...`);

      // Import forks
      res = await fetch("/api/import/forks", { method: "POST" });
      if (!res.ok) throw new Error("Failed to import forks");
      const forkData: ReposImported = await res.json();

      setStatus(`Syncing releases (this may take a moment)...`);

      // Import releases
      res = await fetch("/api/import/releases", { method: "POST" });
      if (!res.ok) throw new Error("Failed to sync releases");
      const releaseData: ReleasesImported = await res.json();

      // Update lastSyncedAt in store and database
      const now = new Date().toISOString();
      setLastSyncedAt(now);
      await fetch("/api/settings/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lastSyncedAt: now } satisfies SettingsChange),
      });

      setStatus(`Done! Own: ${ownedData.stats.created + ownedData.stats.updated}, Stars: ${data.stats.created + data.stats.updated}, Forks: ${forkData.stats.created + forkData.stats.updated}, Releases: ${releaseData.stats.updated}`);

      // Auto-clear status and refresh data
      setTimeout(() => {
        setStatus(null);
        router.refresh();
      }, 3000);

    } catch (error) {
      console.error(error);
      setStatus(errorMessage(error, "Import failed"));
      setTimeout(() => setStatus(null), 3000);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      {status && (
        <span className="text-sm font-medium text-primary animate-pulse">
          {status}
        </span>
      )}
      <button
        onClick={handleImport}
        disabled={isSyncing}
        className="flex items-center gap-2 px-4 py-2 bg-destructive/10 hover:bg-destructive/20 text-destructive border border-destructive/30 rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed shadow-[var(--glow-muted)] hover:shadow-[var(--glow-muted)]"
      >
        {isSyncing ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <DownloadCloud className="w-4 h-4" />
        )}
        <span className="text-sm font-bold tracking-wide">Sync GitHub</span>
      </button>
    </div>
  );
}
