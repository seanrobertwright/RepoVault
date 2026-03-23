"use client";

import { useState, useEffect } from "react";
import {
  BookOpen,
  FolderCode,
  AlertCircle,
  GitPullRequest,
  GitCommit,
  Settings,
  Info,
  AlertTriangle,
} from "lucide-react";
import { ReadmeViewer } from "@/components/github-viewer/ReadmeViewer";
import { FileTreeBrowser } from "@/components/github-viewer/FileTreeBrowser";
import { IssuesTab } from "@/components/github-viewer/IssuesTab";
import { PullRequestsTab } from "@/components/github-viewer/PullRequestsTab";
import { CommitsTab } from "@/components/github-viewer/CommitsTab";
import { ManagementTab } from "@/components/github-viewer/ManagementTab";
import { FileContentPanel } from "@/components/github-viewer/FileContentPanel";

type Tab = "readme" | "code" | "issues" | "prs" | "commits" | "management";

interface InlineGitHubViewerProps {
  repoId: string;
  owner: string;
  name: string;
  fullName: string;
}

export function InlineGitHubViewer({
  repoId,
  owner,
  name,
  fullName,
}: InlineGitHubViewerProps) {
  const [activeTab, setActiveTab] = useState<Tab>("readme");
  const [selectedFile, setSelectedFile] = useState<{ path: string } | null>(null);
  const [treeInitialPath, setTreeInitialPath] = useState<string | undefined>(undefined);
  const [rateLimitRemaining, setRateLimitRemaining] = useState(5000);
  const [rateLimitReset, setRateLimitReset] = useState(0);
  const [defaultBranch, setDefaultBranch] = useState<string | undefined>();
  const [defaultBranchError, setDefaultBranchError] = useState<string | undefined>();
  const [isOwner, setIsOwner] = useState(false);

  const handleRateLimitUpdate = (remaining: number, reset: number) => {
    setRateLimitRemaining((prev) => Math.min(prev, remaining));
    setRateLimitReset(reset);
  };

  const rateLimitLow = rateLimitRemaining < 500;
  const resetMinutes =
    rateLimitReset > 0
      ? Math.max(1, Math.ceil((rateLimitReset * 1000 - Date.now()) / 60000))
      : 0;

  // Reset file selection when repo changes
  useEffect(() => { setSelectedFile(null); setTreeInitialPath(undefined); }, [repoId]);

  // Fetch basic github info for default branch / ownership
  useEffect(() => {
    async function fetchInfo() {
      try {
        const res = await fetch(
          `/api/repos/${encodeURIComponent(repoId)}/github-info`
        );
        if (res.ok) {
          const data = await res.json();
          setDefaultBranch(data.defaultBranch);
          setIsOwner(data.permissions?.admin === true);
        } else {
          const text = await res.text();
          const isRateLimit = res.status === 403 || text.toLowerCase().includes("rate limit");
          if (isRateLimit) {
            setDefaultBranchError("Rate limit exceeded");
          } else if (res.status === 404) {
            setDefaultBranchError("Repository not found");
          } else {
            setDefaultBranchError(`Error ${res.status}`);
          }
          console.error("[InlineGitHubViewer] Failed to fetch default branch:", res.status, text);
        }
      } catch (err: any) {
        if (err instanceof TypeError || err.message?.includes("fetch")) {
          setDefaultBranchError("Network error");
        } else {
          setDefaultBranchError(err.message || "Unknown error");
        }
        console.error("[InlineGitHubViewer] Failed to fetch default branch:", err);
      }
    }
    fetchInfo();
  }, [repoId]);

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "readme", label: "README", icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: "code", label: "Code", icon: <FolderCode className="w-3.5 h-3.5" /> },
    { id: "issues", label: "Issues", icon: <AlertCircle className="w-3.5 h-3.5" /> },
    { id: "prs", label: "PRs", icon: <GitPullRequest className="w-3.5 h-3.5" /> },
    { id: "commits", label: "Commits", icon: <GitCommit className="w-3.5 h-3.5" /> },
    { id: "management", label: "Manage", icon: <Settings className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="flex flex-col h-full w-full">
      {/* Header with repo name */}
      <div className="shrink-0 border-b border-[#b44dff]/20 px-4 py-3">
        <div className="flex items-center gap-2 mb-2">
          <a
            href={`https://github.com/${fullName}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-[#e0e0ff] hover:text-[#00f0ff] transition-colors truncate"
          >
            {fullName}
          </a>
        </div>

        {/* Tab navigation */}
        <div className="flex gap-0.5 -mb-3 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-all whitespace-nowrap ${
                activeTab === tab.id
                  ? "text-[#00f0ff] border-[#00f0ff] bg-[#16162a]/50"
                  : "text-[#8888aa] border-transparent hover:text-[#e0e0ff] hover:bg-[#16162a]/30"
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Rate limit warning */}
      {rateLimitLow && (
        <div className="bg-[#ff6e27]/10 border border-[#ff6e27]/30 rounded-lg px-4 py-2 text-xs text-[#ff6e27] flex items-center gap-2 mx-4 mt-2">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          Rate limit low. Resets in {resetMinutes} min.
        </div>
      )}

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === "readme" ? (
          <ReadmeViewer repoId={repoId} owner={owner} name={name} />
        ) : activeTab === "code" ? (
          selectedFile ? (
            <FileContentPanel
              owner={owner}
              name={name}
              branch={defaultBranch ?? "main"}
              filePath={selectedFile.path}
              onBack={() => {
                const dir = selectedFile.path.includes("/")
                  ? selectedFile.path.substring(0, selectedFile.path.lastIndexOf("/"))
                  : "";
                setTreeInitialPath(dir);
                setSelectedFile(null);
              }}
              onNavigateToDir={(dirPath) => {
                setTreeInitialPath(dirPath);
                setSelectedFile(null);
              }}
            />
          ) : (
            <FileTreeBrowser
              repoId={repoId}
              owner={owner}
              name={name}
              defaultBranch={defaultBranch}
              defaultBranchError={defaultBranchError}
              onFileSelect={(path) => setSelectedFile({ path })}
              initialPath={treeInitialPath}
            />
          )
        ) : activeTab === "issues" ? (
          <IssuesTab
            owner={owner}
            name={name}
            onRateLimitUpdate={handleRateLimitUpdate}
          />
        ) : activeTab === "prs" ? (
          <PullRequestsTab
            owner={owner}
            name={name}
            onRateLimitUpdate={handleRateLimitUpdate}
          />
        ) : activeTab === "commits" ? (
          <CommitsTab
            owner={owner}
            name={name}
            onRateLimitUpdate={handleRateLimitUpdate}
          />
        ) : activeTab === "management" ? (
          <ManagementTab
            owner={owner}
            name={name}
            defaultBranch={defaultBranch}
            isOwner={isOwner}
            onRateLimitUpdate={handleRateLimitUpdate}
          />
        ) : null}
      </div>
    </div>
  );
}
