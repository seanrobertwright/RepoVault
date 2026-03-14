"use client";

import { useState, useEffect } from "react";
import {
  Star,
  GitFork,
  ExternalLink,
  Download,
  Loader2,
} from "lucide-react";
import { CloneDropdown } from "./clone-dropdown";

interface RepoActionsProps {
  repoId: string;
  owner: string;
  repoName: string;
  fullName: string;
  url: string;
}

export function RepoActions({
  repoId,
  owner,
  repoName,
  fullName,
  url,
}: RepoActionsProps) {
  const [starred, setStarred] = useState(false);
  const [starLoading, setStarLoading] = useState(true);
  const [forkLoading, setForkLoading] = useState(false);

  useEffect(() => {
    async function checkStar() {
      try {
        const res = await fetch(`/api/repos/${repoId}/star`);
        if (res.ok) {
          const data = await res.json();
          setStarred(data.starred);
        }
      } catch {
        // ignore
      } finally {
        setStarLoading(false);
      }
    }
    checkStar();
  }, [repoId]);

  async function toggleStar() {
    setStarLoading(true);
    const newStarred = !starred;
    setStarred(newStarred);
    try {
      const res = await fetch(`/api/repos/${repoId}/star`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ starred: newStarred }),
      });
      if (!res.ok) {
        setStarred(!newStarred); // revert
      }
    } catch {
      setStarred(!newStarred); // revert
    } finally {
      setStarLoading(false);
    }
  }

  async function handleFork() {
    setForkLoading(true);
    try {
      const res = await fetch(`/api/repos/${repoId}/fork`, {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        window.open(data.htmlUrl, "_blank");
      }
    } catch {
      // ignore
    } finally {
      setForkLoading(false);
    }
  }

  const downloadUrl = `https://github.com/${owner}/${repoName}/archive/refs/heads/main.zip`;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <CloneDropdown owner={owner} repoName={repoName} />

      {/* Star button */}
      <button
        onClick={toggleStar}
        disabled={starLoading}
        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-all ${
          starred
            ? "bg-[#ff2d95]/20 border-[#ff2d95]/40 text-[#ff2d95] hover:bg-[#ff2d95]/30"
            : "bg-[#ff2d95]/5 border-[#ff2d95]/20 text-[#8888aa] hover:text-[#ff2d95] hover:border-[#ff2d95]/30"
        }`}
      >
        {starLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Star
            className="w-3.5 h-3.5"
            fill={starred ? "currentColor" : "none"}
          />
        )}
        {starred ? "Starred" : "Star"}
      </button>

      {/* Fork button */}
      <button
        onClick={handleFork}
        disabled={forkLoading}
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#b44dff]/10 border border-[#b44dff]/30 text-[#b44dff] hover:bg-[#b44dff]/20 hover:shadow-[0_0_12px_rgba(180,77,255,0.2)] transition-all"
      >
        {forkLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <GitFork className="w-3.5 h-3.5" />
        )}
        Fork
      </button>

      {/* Open in GitHub */}
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] hover:bg-[#00f0ff]/20 hover:shadow-[0_0_12px_rgba(0,240,255,0.2)] transition-all"
      >
        <ExternalLink className="w-3.5 h-3.5" />
        GitHub
      </a>

      {/* Download ZIP */}
      <a
        href={downloadUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#8888aa]/10 border border-[#8888aa]/20 text-[#8888aa] hover:text-[#e0e0ff] hover:border-[#e0e0ff]/30 transition-all"
      >
        <Download className="w-3.5 h-3.5" />
        ZIP
      </a>
    </div>
  );
}
