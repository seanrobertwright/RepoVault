"use client";

import { useState } from "react";
import { DownloadCloud, Loader2 } from "lucide-react";

export function ImportButton() {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const handleImport = async () => {
    setLoading(true);
    setStatus("Importing your repos...");

    try {
      // Import owned repos
      let res = await fetch("/api/import/owned", { method: "POST" });
      if (!res.ok) throw new Error("Failed to import owned repos");
      const ownedData = await res.json();

      setStatus("Importing stars...");

      // Import stars
      res = await fetch("/api/import/stars", { method: "POST" });
      if (!res.ok) throw new Error("Failed to import stars");
      let data = await res.json();

      setStatus(`Importing forks...`);

      // Import forks
      res = await fetch("/api/import/forks", { method: "POST" });
      if (!res.ok) throw new Error("Failed to import forks");
      const forkData = await res.json();

      setStatus(`Syncing releases (this may take a moment)...`);

      // Import releases
      res = await fetch("/api/import/releases", { method: "POST" });
      if (!res.ok) throw new Error("Failed to sync releases");
      const releaseData = await res.json();

      setStatus(`Done! Own: ${ownedData.stats?.created + ownedData.stats?.updated}, Stars: ${data.stats?.created + data.stats?.updated}, Forks: ${forkData.stats?.created + forkData.stats?.updated}, Releases: ${releaseData.stats?.updated}`);
      
      // Auto-clear status and refresh the page
      setTimeout(() => {
        setStatus(null);
        window.location.reload();
      }, 3000);
      
    } catch (error: any) {
      console.error(error);
      setStatus(error.message || "Import failed");
      setTimeout(() => setStatus(null), 3000);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      {status && (
        <span className="text-sm font-medium text-[#00f0ff] animate-pulse">
          {status}
        </span>
      )}
      <button
        onClick={handleImport}
        disabled={loading}
        className="flex items-center gap-2 px-4 py-2 bg-[#ff2d95]/10 hover:bg-[#ff2d95]/20 text-[#ff2d95] border border-[#ff2d95]/30 rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_10px_rgba(255,45,149,0.15)] hover:shadow-[0_0_15px_rgba(255,45,149,0.25)]"
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <DownloadCloud className="w-4 h-4" />
        )}
        <span className="text-sm font-bold tracking-wide">Sync GitHub</span>
      </button>
    </div>
  );
}
