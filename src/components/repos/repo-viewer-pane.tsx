"use client";

import { useState, useEffect, useRef } from "react";
import {
  X,
  Code,
  FileText,
  Star,
  GitFork,
} from "lucide-react";
import { FileTree } from "./file-tree";
import { ReadmeViewer } from "./readme-viewer";
import { RepoActions } from "./repo-actions";
import type { RepoCardData } from "@/components/dashboard/repo-card";

/** Language color mapping */
const languageColors: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Rust: "#dea584",
  Go: "#00ADD8",
  Java: "#b07219",
  "C++": "#f34b7d",
  C: "#555555",
  Ruby: "#701516",
  Swift: "#F05138",
  Kotlin: "#A97BFF",
  PHP: "#4F5D95",
  Shell: "#89e051",
  Dart: "#00B4AB",
  Lua: "#000080",
  Zig: "#ec915c",
  Elixir: "#6e4a7e",
  Haskell: "#5e5086",
  Scala: "#c22d40",
  Vue: "#41b883",
  CSS: "#563d7c",
  HTML: "#e34c26",
};

type Tab = "code" | "readme";

interface RepoViewerPaneProps {
  repo: RepoCardData;
  onClose: () => void;
}

export function RepoViewerPane({ repo, onClose }: RepoViewerPaneProps) {
  const [activeTab, setActiveTab] = useState<Tab>("code");
  const [isVisible, setIsVisible] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Trigger slide-in animation
  useEffect(() => {
    // Small delay to ensure initial state renders, then animate in
    const timer = setTimeout(() => setIsVisible(true), 10);
    return () => clearTimeout(timer);
  }, []);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        handleClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  function handleClose() {
    setIsVisible(false);
    // Wait for animation to complete before unmounting
    setTimeout(onClose, 300);
  }

  function handleBackdropClick(e: React.MouseEvent) {
    if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
      handleClose();
    }
  }

  const langColor = repo.language
    ? languageColors[repo.language] || "#8888aa"
    : null;

  return (
    <div
      className={`fixed inset-0 z-50 transition-all duration-300 ${
        isVisible ? "bg-black/40 backdrop-blur-sm" : "bg-transparent"
      }`}
      onClick={handleBackdropClick}
    >
      <div
        ref={panelRef}
        className={`absolute top-0 right-0 h-full w-full sm:w-[85%] md:w-[65%] lg:w-[50%] xl:w-[45%] bg-[#16162a] border-l border-[#ff2d95]/20 shadow-[-4px_0_40px_rgba(0,0,0,0.5)] flex flex-col transition-transform duration-300 ease-out ${
          isVisible ? "translate-x-0" : "translate-x-full"
        }`}
        style={{
          boxShadow: isVisible
            ? "-4px 0 40px rgba(0,0,0,0.5), -1px 0 0 rgba(0,240,255,0.15)"
            : "none",
        }}
      >
        {/* Header section */}
        <div className="shrink-0 border-b border-[#ff2d95]/10">
          {/* Top bar with close button and repo name */}
          <div className="flex items-start justify-between px-5 pt-4 pb-3">
            <div className="min-w-0 flex-1">
              <a
                href={repo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-lg font-bold text-[#e0e0ff] hover:text-[#00f0ff] transition-colors truncate block"
                style={{ textShadow: "0 0 15px rgba(0, 240, 255, 0.2)" }}
              >
                {repo.fullName}
              </a>
              {repo.description && (
                <p className="text-xs text-[#8888aa] mt-1 line-clamp-2">
                  {repo.description}
                </p>
              )}
            </div>
            <button
              onClick={handleClose}
              className="shrink-0 ml-3 p-1.5 rounded-lg text-[#8888aa] hover:text-[#ff2d95] hover:bg-[#ff2d95]/10 transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Stats bar */}
          <div className="flex items-center gap-4 px-5 pb-3 text-xs text-[#8888aa] flex-wrap">
            {repo.language && (
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: langColor || "#8888aa" }}
                />
                <span className="text-[#e0e0ff]">{repo.language}</span>
              </div>
            )}
            <div className="flex items-center gap-1">
              <Star className="w-3.5 h-3.5 text-[#ff2d95]" />
              <span>{formatCount(repo.stargazersCount)}</span>
            </div>
            <div className="flex items-center gap-1">
              <GitFork className="w-3.5 h-3.5 text-[#b44dff]" />
              <span>{formatCount(repo.forksCount)}</span>
            </div>
            {repo.tags && repo.tags.length > 0 && (
              <div className="flex items-center gap-1.5 ml-auto">
                {repo.tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag.id}
                    className="text-[10px] px-1.5 py-0.5 rounded-full border"
                    style={{
                      borderColor: `${tag.color}40`,
                      color: tag.color,
                      backgroundColor: `${tag.color}10`,
                    }}
                  >
                    {tag.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Actions bar */}
          <div className="px-5 pb-3">
            <RepoActions
              repoId={repo.id}
              owner={repo.owner}
              repoName={repo.name}
              fullName={repo.fullName}
              url={repo.url}
            />
          </div>

          {/* Tabs */}
          <div className="flex border-t border-[#ff2d95]/10">
            <button
              onClick={() => setActiveTab("code")}
              className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium transition-all border-b-2 ${
                activeTab === "code"
                  ? "text-[#00f0ff] border-[#00f0ff] bg-[#00f0ff]/5"
                  : "text-[#8888aa] border-transparent hover:text-[#e0e0ff] hover:bg-[#b44dff]/5"
              }`}
            >
              <Code className="w-4 h-4" />
              Code
            </button>
            <button
              onClick={() => setActiveTab("readme")}
              className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium transition-all border-b-2 ${
                activeTab === "readme"
                  ? "text-[#00f0ff] border-[#00f0ff] bg-[#00f0ff]/5"
                  : "text-[#8888aa] border-transparent hover:text-[#e0e0ff] hover:bg-[#b44dff]/5"
              }`}
            >
              <FileText className="w-4 h-4" />
              README
            </button>
          </div>
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-auto min-h-0">
          {activeTab === "code" ? (
            <FileTree
              repoId={repo.id}
              owner={repo.owner}
              repoName={repo.name}
            />
          ) : (
            <ReadmeViewer
              repoId={repo.id}
              owner={repo.owner}
              repoName={repo.name}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return n.toString();
}
