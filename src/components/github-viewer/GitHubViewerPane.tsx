"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Star,
  GitFork,
  Eye,
  ExternalLink,
  Copy,
  Check,
  ChevronDown,
  FolderCode,
  Info,
  Scale,
  Tag,
  GitBranch,
  Terminal,
  Globe,
  Calendar,
  HardDrive,
  BookOpen,
  AlertCircle,
  GitPullRequest,
  GitCommit,
  AlertTriangle,
  Settings,
  Play,
  LayoutGrid,
  Shield,
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Download,
  Network,
} from "lucide-react";
import type { RepoCardData } from "@/components/dashboard/repo-card";
import { ReadmeViewer } from "./ReadmeViewer";
import { FileTreeBrowser } from "./FileTreeBrowser";
import { IssuesTab } from "./IssuesTab";
import { PullRequestsTab } from "./PullRequestsTab";
import { CommitsTab } from "./CommitsTab";
import { GraphPaneContent } from "@/components/graph/GraphPaneContent";
import { ManagementTab } from "./ManagementTab";
import { WikiTab } from "./WikiTab";
import { ActionsTab } from "./ActionsTab";
import { ProjectsTab } from "./ProjectsTab";
import { InsightsTab } from "./InsightsTab";
import { AgentsTab } from "./AgentsTab";
import { SecurityTab } from "./SecurityTab";
import { FileContentPanel } from "./FileContentPanel";
import { AddToCollectionButton } from "./AddToCollectionButton";
import { SyncForkButton } from "./sync-fork-button";
import { FollowUserButton } from "@/components/user-vault/follow-user-button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatCount } from "@/lib/format";
import { useRemainingSeconds } from "@/hooks/use-remaining-seconds";
import { useTimer } from "@/hooks/use-timer";
import { useToast } from "@/components/ui/toast";
import { signInAddress } from "@/shell/session";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { errorMessage } from "@/lib/errors";
import type { ErrorBody, GitHubRepoName, PermissionNeeded, Starred } from "@/generated/api-types";

type Tab = "readme" | "code" | "issues" | "prs" | "commits" | "graph" | "wiki" | "actions" | "projects" | "security" | "insights" | "agents" | "management" | "about";

interface GitHubInfo {
  fullName: string;
  description: string | null;
  homepage: string | null;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  watchersCount: number;
  openIssuesCount: number;
  defaultBranch: string;
  license: { name: string; spdxId: string } | null;
  topics: string[];
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
  size: number;
  isArchived: boolean;
  isFork: boolean;
  parentFullName: string | null;
  isTemplate: boolean;
  hasWiki: boolean;
  hasPages: boolean;
  htmlUrl: string;
  cloneUrl: string;
  sshUrl: string;
  subscribersCount: number;
  owner: {
    login: string;
    avatarUrl: string;
    htmlUrl: string;
  };
  permissions?: {
    admin: boolean;
    push: boolean;
    pull: boolean;
  };
}

interface GitHubViewerPaneProps {
  repo: RepoCardData;
  onClose: () => void;
}

export function GitHubViewerPane({ repo, onClose }: GitHubViewerPaneProps) {
  const [activeTab, setActiveTab] = useState<Tab>("readme");
  const [githubInfo, setGithubInfo] = useState<GitHubInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [defaultBranchError, setDefaultBranchError] = useState<string | undefined>();
  const [selectedFile, setSelectedFile] = useState<{ path: string } | null>(null);
  const [treeInitialPath, setTreeInitialPath] = useState<string | undefined>(undefined);
  const [rateLimitRemaining, setRateLimitRemaining] = useState(5000);
  const [rateLimitReset, setRateLimitReset] = useState(0);
  const [starred, setStarred] = useState(false);
  const [starLoading, setStarLoading] = useState(false);
  const [starCount, setStarCount] = useState(repo.stargazersCount);

  const handleRateLimitUpdate = (remaining: number, reset: number) => {
    setRateLimitRemaining(prev => Math.min(prev, remaining));
    setRateLimitReset(reset);
  };

  const rateLimitLow = rateLimitRemaining < 500;

  // Reset file selection when repo changes
  const [shownRepoId, setShownRepoId] = useState(repo.id);
  if (shownRepoId !== repo.id) {
    setShownRepoId(repo.id);
    setSelectedFile(null);
    setTreeInitialPath(undefined);
  }

  // Fetch extended GitHub info
  useEffect(() => {
    let cancelled = false;
    async function fetchInfo() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/repos/${encodeURIComponent(repo.id)}/github-info`);
        if (!res.ok) {
          // Classify the error for defaultBranchError
          const text = await res.text();
          if (cancelled) return;
          const isRateLimit = res.status === 403 || text.toLowerCase().includes("rate limit");
          if (isRateLimit) {
            setDefaultBranchError("Rate limit exceeded");
          } else if (res.status === 404) {
            setDefaultBranchError("Repository not found");
          } else {
            setDefaultBranchError(`Error ${res.status}`);
          }
          try {
            const data = JSON.parse(text);
            throw new Error(data.error || `Error ${res.status}`);
          } catch {
            throw new Error(`Error ${res.status}`);
          }
        }
        const data = await res.json();
        if (cancelled) return;
        setGithubInfo(data);
        setStarCount(data.stargazersCount);
      } catch (err) {
        if (cancelled) return;
        const message = errorMessage(err, "");
        console.error("[GitHubViewerPane] Failed to fetch default branch:", err);
        if (!defaultBranchError) {
          // Classify network/fetch errors
          if (err instanceof TypeError || message.includes("fetch")) {
            setDefaultBranchError("Network error");
          } else if (!message.startsWith("Error ")) {
            setDefaultBranchError(message || "Unknown error");
          }
        }
        setError(message || "Failed to load repository info");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchInfo();
    return () => {
      cancelled = true;
    };
  }, [repo.id]);

  // Check if user has starred this repo
  useEffect(() => {
    let cancelled = false;
    async function checkStarred() {
      try {
        const res = await fetch(`/api/github/star?fullName=${encodeURIComponent(`${repo.owner}/${repo.name}`)}`);
        if (res.ok) {
          const data: Starred = await res.json();
          if (!cancelled) setStarred(data.starred);
        }
      } catch {
        // Silently fail — button defaults to unstarred
      }
    }
    checkStarred();
    return () => {
      cancelled = true;
    };
  }, [repo.owner, repo.name]);

  const handleStarToggle = useCallback(async () => {
    if (starLoading) return;
    const wasStarred = starred;
    const prevCount = starCount;

    // Optimistic update
    setStarred(!wasStarred);
    setStarCount(wasStarred ? prevCount - 1 : prevCount + 1);
    setStarLoading(true);

    try {
      const res = await fetch("/api/github/star", {
        method: wasStarred ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: `${repo.owner}/${repo.name}` } satisfies GitHubRepoName),
      });

      if (!res.ok) {
        setStarred(wasStarred);
        setStarCount(prevCount);
      }
    } catch {
      setStarred(wasStarred);
      setStarCount(prevCount);
    } finally {
      setStarLoading(false);
    }
  }, [starred, starCount, starLoading, repo.owner, repo.name]);

  // All tabs render their content INLINE inside the pane (switch activeTab) — the
  // Graph tab included, so it slides in with the rest and keeps the dashboard
  // chrome, rather than navigating to the standalone chrome-less route.
  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "readme", label: "README", icon: <BookOpen className="w-4 h-4" /> },
    { id: "code", label: "Code", icon: <FolderCode className="w-4 h-4" /> },
    { id: "issues", label: "Issues", icon: <AlertCircle className="w-3.5 h-3.5" /> },
    { id: "prs", label: "Pull Requests", icon: <GitPullRequest className="w-3.5 h-3.5" /> },
    { id: "commits", label: "Commits", icon: <GitCommit className="w-3.5 h-3.5" /> },
    { id: "graph", label: "Graph", icon: <Network className="w-3.5 h-3.5" /> },
    { id: "wiki", label: "Wiki", icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: "actions", label: "Actions", icon: <Play className="w-3.5 h-3.5" /> },
    { id: "projects", label: "Projects", icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: "security", label: "Security", icon: <Shield className="w-3.5 h-3.5" /> },
    { id: "insights", label: "Insights", icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: "agents", label: "Agents", icon: <Bot className="w-3.5 h-3.5" /> },
    { id: "management", label: "Management", icon: <Settings className="w-3.5 h-3.5" /> },
    { id: "about", label: "About", icon: <Info className="w-4 h-4" /> },
  ];

  // Scrollable tab bar — uses CSS transform (not browser scroll) for reliability
  const tabsTrackRef = useRef<HTMLDivElement>(null);
  const tabsViewportRef = useRef<HTMLDivElement>(null);
  const [tabOffset, setTabOffset] = useState(0);
  const [canScroll, setCanScroll] = useState({ left: false, right: false });

  // Compute max offset directly from DOM (avoids stale closure issues)
  const getMaxOffset = useCallback(() => {
    const track = tabsTrackRef.current;
    const viewport = tabsViewportRef.current;
    if (!track || !viewport) return 0;
    return Math.max(0, track.scrollWidth - viewport.clientWidth);
  }, []);

  // Update arrow visibility whenever layout or offset changes
  useEffect(() => {
    const update = () => {
      const max = getMaxOffset();
      setCanScroll({ left: tabOffset > 0, right: tabOffset < max });
    };
    update();
    const track = tabsTrackRef.current;
    const viewport = tabsViewportRef.current;
    if (!track || !viewport) return;
    const ro = new ResizeObserver(update);
    ro.observe(track);
    ro.observe(viewport);
    return () => ro.disconnect();
  }, [tabOffset, getMaxOffset]);

  const scrollTabs = (direction: "left" | "right") => {
    // Measure max directly from DOM every click — never stale
    const max = getMaxOffset();
    if (max <= 0) return;
    setTabOffset((prev) => {
      const step = 200;
      const next = prev + (direction === "left" ? -step : step);
      return Math.max(0, Math.min(next, max));
    });
  };

  return (
    <Sheet open onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <SheetContent
        side="right"
        className="sm:max-w-[75vw] w-full p-0 gap-0 flex flex-col border-l border-border"
      >
        {/* Accessible title for screen readers */}
        <SheetTitle className="sr-only">
          {repo.owner}/{repo.name}
        </SheetTitle>

        {/* Header */}
        <div className="shrink-0 border-b border-border px-5 py-4 overflow-visible">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-1">
                {githubInfo?.owner?.avatarUrl && (
                  <img
                    src={githubInfo.owner.avatarUrl}
                    alt={repo.owner}
                    className="w-6 h-6 rounded-full border border-border"
                  />
                )}
                <a
                  href={`https://github.com/${repo.owner}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  {repo.owner}
                </a>
                <FollowUserButton login={repo.owner} />
                <span className="text-muted-foreground/50">/</span>
                <h2
                  className="text-lg font-bold text-foreground truncate"
                  style={{ textShadow: "var(--glow-muted)" }}
                >
                  {repo.name}
                </h2>
              </div>
              {repo.description && (
                <p className="text-sm text-muted-foreground line-clamp-2 mt-1">
                  {repo.description}
                </p>
              )}

              {/* Stats row */}
              <div className="flex items-center gap-4 mt-3 text-xs">
                <StatBadge
                  icon={<Star className="w-3.5 h-3.5" />}
                  value={formatCount(starCount)}
                  label="stars"
                  className="text-primary"
                />
                <StatBadge
                  icon={<GitFork className="w-3.5 h-3.5" />}
                  value={formatCount(githubInfo?.forksCount ?? repo.forksCount)}
                  label="forks"
                  className="text-chart-4"
                />
                {githubInfo && (
                  <StatBadge
                    icon={<Eye className="w-3.5 h-3.5" />}
                    value={formatCount(githubInfo.subscribersCount)}
                    label="watchers"
                    className="text-chart-5"
                  />
                )}
                {(githubInfo?.language || repo.language) && (
                  <span className="inline-flex items-center gap-1.5 text-foreground/80">
                    <span className="w-2.5 h-2.5 rounded-full bg-primary" />
                    {githubInfo?.language || repo.language}
                  </span>
                )}
                {githubInfo?.license && (
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <Scale className="w-3.5 h-3.5" />
                    {githubInfo.license.spdxId || githubInfo.license.name}
                  </span>
                )}
              </div>

              {/* Sync Fork */}
              {githubInfo?.isFork && githubInfo.parentFullName && repo.behindBy != null && repo.behindBy > 0 && (
                <div className="mt-3">
                  <SyncForkButton
                    owner={repo.owner}
                    repo={repo.name}
                    branch={githubInfo.defaultBranch}
                    behindBy={repo.behindBy}
                    parentFullName={githubInfo.parentFullName}
                  />
                </div>
              )}

              {/* Topics */}
              {githubInfo?.topics && githubInfo.topics.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {githubInfo.topics.map((topic) => (
                    <span
                      key={topic}
                      className="text-xs px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Action buttons (close handled by Sheet's built-in X) */}
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`https://github.com/${repo.owner}/${repo.name}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-muted-foreground hover:text-primary transition-colors flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open on GitHub
              </a>
            </div>
          </div>

          {/* Clone/Fork options + Collection */}
          <div className="mt-3 flex items-start gap-2">
            <CloneOptions
              owner={repo.owner}
              name={repo.name}
              fullName={repo.fullName}
              cloneUrl={githubInfo?.cloneUrl}
              sshUrl={githubInfo?.sshUrl}
              htmlUrl={repo.url}
              defaultBranch={githubInfo?.defaultBranch}
              starred={starred}
              starLoading={starLoading}
              onStarToggle={handleStarToggle}
            />
            <AddToCollectionButton repoId={repo.id} />
          </div>

          {/* Tab navigation - transform-based scrolling (no browser scroll) */}
          <div className="flex items-end mt-4 -mb-4">
            {/* Left arrow */}
            <button
              onClick={() => scrollTabs("left")}
              className={`shrink-0 flex items-center justify-center w-7 h-9 rounded-tl-lg border-b-2 border-transparent transition-colors ${
                canScroll.left
                  ? "text-muted-foreground hover:text-foreground hover:bg-card/30 cursor-pointer"
                  : "text-muted-foreground/20 cursor-default"
              }`}
              aria-label="Scroll tabs left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Viewport — clips the track; no overflow-x needed */}
            <div
              ref={tabsViewportRef}
              style={{ flex: "1 1 0%", minWidth: 0, overflow: "hidden" }}
            >
              {/* Track — holds all tabs, translated by tabOffset */}
              <div
                ref={tabsTrackRef}
                style={{
                  display: "flex",
                  gap: "0.25rem",
                  width: "max-content",
                  transform: `translateX(-${tabOffset}px)`,
                  transition: "transform 0.25s ease-out",
                }}
              >
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-t-lg border-b-2 transition-all whitespace-nowrap ${
                      activeTab === tab.id
                        ? "text-primary border-primary bg-card/50"
                        : "text-muted-foreground border-transparent hover:text-foreground hover:bg-card/30"
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Right arrow */}
            <button
              onClick={() => scrollTabs("right")}
              className={`shrink-0 flex items-center justify-center w-7 h-9 rounded-tr-lg border-b-2 border-transparent transition-colors ${
                canScroll.right
                  ? "text-muted-foreground hover:text-foreground hover:bg-card/30 cursor-pointer"
                  : "text-muted-foreground/20 cursor-default"
              }`}
              aria-label="Scroll tabs right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Rate limit warning banner */}
        {rateLimitLow && (
          <div className="bg-destructive/10 border border-destructive/30 rounded-lg px-4 py-2 text-xs text-destructive flex items-center gap-2 mx-4 mt-2">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
            Rate limit low — data may be stale. Resets in <ResetMinutes resetAt={rateLimitReset} /> min.
          </div>
        )}

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto">
          {error ? (
            <div className="p-6">
              <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
                {error}
              </div>
            </div>
          ) : activeTab === "readme" ? (
            <ReadmeViewer repoId={repo.id} owner={repo.owner} name={repo.name} />
          ) : activeTab === "code" ? (
            selectedFile ? (
              <FileContentPanel
                owner={repo.owner}
                name={repo.name}
                branch={githubInfo?.defaultBranch ?? "main"}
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
                repoId={repo.id}
                owner={repo.owner}
                name={repo.name}
                defaultBranch={githubInfo?.defaultBranch}
                defaultBranchError={defaultBranchError}
                onFileSelect={(path) => setSelectedFile({ path })}
                initialPath={treeInitialPath}
              />
            )
          ) : activeTab === "issues" ? (
            <IssuesTab
              owner={repo.owner}
              name={repo.name}
              onRateLimitUpdate={handleRateLimitUpdate}
            />
          ) : activeTab === "prs" ? (
            <PullRequestsTab
              owner={repo.owner}
              name={repo.name}
              onRateLimitUpdate={handleRateLimitUpdate}
            />
          ) : activeTab === "commits" ? (
            <CommitsTab
              owner={repo.owner}
              name={repo.name}
              onRateLimitUpdate={handleRateLimitUpdate}
            />
          ) : activeTab === "graph" ? (
            <div className="p-4">
              <GraphPaneContent owner={repo.owner} name={repo.name} />
            </div>
          ) : activeTab === "projects" ? (
            <ProjectsTab
              owner={repo.owner}
              name={repo.name}
              onRateLimitUpdate={handleRateLimitUpdate}
            />
          ) : activeTab === "wiki" ? (
            <WikiTab
              owner={repo.owner}
              name={repo.name}
            />
          ) : activeTab === "insights" ? (
            <InsightsTab
              owner={repo.owner}
              name={repo.name}
              onRateLimitUpdate={handleRateLimitUpdate}
            />
          ) : activeTab === "agents" ? (
            <AgentsTab
              owner={repo.owner}
              name={repo.name}
              onRateLimitUpdate={handleRateLimitUpdate}
            />
          ) : activeTab === "security" ? (
            <SecurityTab
              owner={repo.owner}
              name={repo.name}
              onRateLimitUpdate={handleRateLimitUpdate}
            />
          ) : activeTab === "actions" ? (
            <ActionsTab
              owner={repo.owner}
              name={repo.name}
            />
          ) : activeTab === "management" ? (
            <ManagementTab
              owner={repo.owner}
              name={repo.name}
              defaultBranch={githubInfo?.defaultBranch}
              isOwner={githubInfo?.permissions?.admin === true}
              isArchived={githubInfo?.isArchived}
              onRateLimitUpdate={handleRateLimitUpdate}
            />
          ) : (
            <AboutTab info={githubInfo} loading={loading} />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Whole minutes until the rate limit resets. `resetAt` is in epoch seconds, 0 if unknown. */
function ResetMinutes({ resetAt }: { resetAt: number }) {
  const seconds = useRemainingSeconds(resetAt * 1000) ?? 0;
  return resetAt > 0 ? Math.max(1, Math.ceil(seconds / 60)) : 0;
}

/* ---------- Clone/Fork dropdown ---------- */

function CloneOptions({
  owner,
  name,
  fullName,
  cloneUrl,
  sshUrl,
  htmlUrl,
  defaultBranch,
  starred,
  starLoading,
  onStarToggle,
}: {
  owner: string;
  name: string;
  fullName: string;
  cloneUrl?: string;
  sshUrl?: string;
  htmlUrl: string;
  defaultBranch?: string;
  starred: boolean;
  starLoading: boolean;
  onStarToggle: () => void;
}) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const startCopiedTimer = useTimer();
  const [forked, setForked] = useState(false);
  const [forkLoading, setForkLoading] = useState(false);
  const [showForkConfirm, setShowForkConfirm] = useState(false);

  const httpsUrl = cloneUrl || `https://github.com/${owner}/${name}.git`;
  const ssh = sshUrl || `git@github.com:${owner}/${name}.git`;
  const ghCli = `gh repo clone ${owner}/${name}`;

  const handleCopy = async (text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(label);
    startCopiedTimer(() => setCopied(null), 2000);
  };

  const handleForkConfirm = async () => {
    setForkLoading(true);
    try {
      const res = await fetch("/api/github/fork", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName } satisfies GitHubRepoName),
      });
      if (res.ok) {
        setForked(true);
        setShowForkConfirm(false);
        showToast({ type: "success", message: `Successfully forked ${fullName} to your account.` });
      } else {
        const data: Partial<PermissionNeeded & ErrorBody> = await res.json();
        if (data.reauth) {
          showToast({
            type: "warning",
            message: "Additional permissions required to fork.",
            action: { label: "Re-authorize", href: signInAddress() },
          });
        } else {
          showToast({ type: "error", message: data.error || "Failed to fork repository." });
        }
        setShowForkConfirm(false);
      }
    } catch {
      showToast({ type: "error", message: "Failed to fork repository." });
      setShowForkConfirm(false);
    } finally {
      setForkLoading(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex gap-2">
        <button
          onClick={() => setOpen(!open)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-chart-5/10 border border-chart-5/30 text-chart-5 hover:bg-chart-5/20 transition-all"
        >
          <Terminal className="w-3.5 h-3.5" />
          Clone
          <ChevronDown className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        <button
          onClick={onStarToggle}
          disabled={starLoading}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
            starred
              ? "bg-chart-4/20 border border-chart-4/50 text-chart-4 shadow-[0_0_12px_rgba(240,192,0,0.4)] hover:bg-chart-4/15 hover:border-chart-4/30 hover:shadow-none"
              : "bg-chart-4/10 border border-chart-4/20 text-chart-4 hover:bg-chart-4/20 hover:border-chart-4/40 hover:shadow-[0_0_12px_rgba(240,192,0,0.3)]"
          } disabled:opacity-50`}
        >
          <Star className="w-3.5 h-3.5" fill={starred ? "currentColor" : "none"} />
          {starred ? "Starred" : "Star"}
        </button>
        <button
          onClick={() => !forked && setShowForkConfirm(true)}
          disabled={forked}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
            forked
              ? "bg-ring/20 border border-ring/50 text-ring shadow-[var(--glow-muted)] cursor-default"
              : "bg-ring/10 border border-ring/30 text-ring hover:bg-ring/20"
          }`}
        >
          {forked ? <Check className="w-3.5 h-3.5" /> : <GitFork className="w-3.5 h-3.5" />}
          {forked ? "Forked" : "Fork"}
        </button>
      </div>

      <ConfirmDialog
        open={showForkConfirm}
        onConfirm={handleForkConfirm}
        onCancel={() => setShowForkConfirm(false)}
        title="Fork this repository?"
        description={`This will create a fork of ${fullName} in your GitHub account.`}
        confirmLabel="Fork Repository"
        cancelLabel="Never Mind"
        confirmLoading={forkLoading}
        confirmLoadingLabel="Forking..."
        variant="cyan"
      />

      {open && (
        <div className="absolute top-full left-0 mt-2 w-96 bg-card border border-border rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] z-50 overflow-hidden">
          <div className="p-3 space-y-2">
            <CloneRow label="HTTPS" value={httpsUrl} copied={copied} onCopy={handleCopy} />
            <CloneRow label="SSH" value={ssh} copied={copied} onCopy={handleCopy} />
            <CloneRow label="GitHub CLI" value={ghCli} copied={copied} onCopy={handleCopy} />
          </div>
          <div className="border-t border-border px-3 py-2.5 space-y-1.5">
            <a
              href={`x-github-client://openRepo/${htmlUrl}`}
              className="flex items-center gap-2 w-full px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground rounded-md hover:bg-muted/50 transition-colors"
            >
              <Monitor className="w-3.5 h-3.5" />
              Open with GitHub Desktop
            </a>
            <a
              href={`${htmlUrl}/archive/refs/heads/${defaultBranch || "main"}.zip`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 w-full px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground rounded-md hover:bg-muted/50 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download ZIP
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

function CloneRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: string | null;
  onCopy: (text: string, label: string) => void;
}) {
  return (
    <div>
      <label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 block">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <input
          readOnly
          value={value}
          className="flex-1 min-w-0 bg-background border border-border rounded-md px-2.5 py-1.5 text-xs text-foreground font-mono outline-none focus:border-primary/40 truncate"
          onClick={(e) => (e.target as HTMLInputElement).select()}
        />
        <button
          onClick={() => onCopy(value, label)}
          className="shrink-0 p-1.5 rounded-md border border-border text-muted-foreground hover:text-primary hover:border-primary/30 transition-all"
          title={`Copy ${label}`}
        >
          {copied === label ? (
            <Check className="w-3.5 h-3.5 text-chart-5" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}

/* ---------- About tab ---------- */

function AboutTab({
  info,
  loading,
}: {
  info: GitHubInfo | null;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="p-6 flex flex-col gap-4">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-5 bg-card rounded animate-pulse" style={{ width: `${60 + ((i * 17) % 30)}%` }} />
        ))}
      </div>
    );
  }

  if (!info) {
    return (
      <div className="p-6 text-muted-foreground text-sm">
        Could not load repository details.
      </div>
    );
  }

  return (
    <div className="p-6 flex flex-col gap-5">
      {/* Description */}
      {info.description && (
        <div>
          <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">About</h3>
          <p className="text-sm text-foreground/90 leading-relaxed">{info.description}</p>
        </div>
      )}

      {/* Links */}
      <div className="flex flex-col gap-2">
        {info.homepage && (
          <a
            href={info.homepage}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-sm text-primary hover:text-primary/80 transition-colors"
          >
            <Globe className="w-4 h-4" />
            {info.homepage}
          </a>
        )}
        <a
          href={info.htmlUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-sm text-primary hover:text-primary/80 transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
          View on GitHub
        </a>
      </div>

      {/* Metadata grid */}
      <div className="grid grid-cols-2 gap-3">
        <MetaCard icon={<Star className="w-4 h-4" />} label="Stars" value={info.stargazersCount.toLocaleString()} className="text-primary" />
        <MetaCard icon={<GitFork className="w-4 h-4" />} label="Forks" value={info.forksCount.toLocaleString()} className="text-chart-4" />
        <MetaCard icon={<Eye className="w-4 h-4" />} label="Watchers" value={info.subscribersCount.toLocaleString()} className="text-chart-5" />
        <MetaCard icon={<HardDrive className="w-4 h-4" />} label="Size" value={formatSize(info.size)} className="text-chart-2" />
        <MetaCard icon={<GitBranch className="w-4 h-4" />} label="Default Branch" value={info.defaultBranch} className="text-chart-5" />
        {info.license && (
          <MetaCard icon={<Scale className="w-4 h-4" />} label="License" value={info.license.name} className="text-chart-3" />
        )}
        <MetaCard
          icon={<Calendar className="w-4 h-4" />}
          label="Created"
          value={new Date(info.createdAt).toLocaleDateString()}
          className="text-muted-foreground"
        />
        <MetaCard
          icon={<Calendar className="w-4 h-4" />}
          label="Last Push"
          value={new Date(info.pushedAt).toLocaleDateString()}
          className="text-muted-foreground"
        />
      </div>

      {/* Topics */}
      {info.topics.length > 0 && (
        <div>
          <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5" />
            Topics
          </h3>
          <div className="flex flex-wrap gap-2">
            {info.topics.map((topic) => (
              <a
                key={topic}
                href={`https://github.com/topics/${topic}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary hover:bg-primary/20 transition-all"
              >
                {topic}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Flags */}
      <div className="flex flex-wrap gap-2">
        {info.isArchived && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-destructive/10 border border-destructive/20 text-destructive">
            Archived
          </span>
        )}
        {info.isFork && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-ring/10 border border-ring/20 text-ring">
            Fork
          </span>
        )}
        {info.isTemplate && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-chart-5/10 border border-chart-5/20 text-chart-5">
            Template
          </span>
        )}
        {info.hasWiki && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-muted/50 border border-border text-muted-foreground">
            Wiki
          </span>
        )}
        {info.hasPages && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-muted/50 border border-border text-muted-foreground">
            Pages
          </span>
        )}
      </div>
    </div>
  );
}

function MetaCard({
  icon,
  label,
  value,
  className: colorClassName,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  className: string;
}) {
  return (
    <div className="bg-card border border-border rounded-xl p-3 transition-all">
      <div className={`flex items-center gap-2 mb-1 ${colorClassName}`}>
        {icon}
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
      </div>
      <p className="text-sm font-semibold text-foreground truncate">{value}</p>
    </div>
  );
}

/* ---------- Helpers ---------- */

function formatSize(kb: number): string {
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(1)} GB`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb} KB`;
}

function StatBadge({
  icon,
  value,
  className: colorClassName,
  label,
}: {
  icon: React.ReactNode;
  value: string;
  className: string;
  label: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 ${colorClassName}`}
      title={label}
    >
      {icon}
      <span className="font-semibold">{value}</span>
    </span>
  );
}
