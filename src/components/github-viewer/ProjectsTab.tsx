"use client";

import { useState, useEffect } from "react";
import {
  LayoutGrid,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  ExternalLink,
  GitPullRequest,
  FileText,
  Circle,
} from "lucide-react";

interface ProjectItem {
  id: string;
  type: string;
  title: string;
  number?: number;
  state?: string;
  url?: string;
  status: string;
}

interface Project {
  id: string;
  title: string;
  description: string | null;
  url: string;
  closed: boolean;
  number: number;
  items: ProjectItem[];
}

interface ProjectsResponse {
  projects: Project[];
  scopeError: boolean;
}

interface ProjectsTabProps {
  owner: string;
  name: string;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

export function ProjectsTab({ owner, name, onRateLimitUpdate }: ProjectsTabProps) {
  const [data, setData] = useState<ProjectsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchProjects() {
      setLoading(true);
      setError(null);

      try {
        const res = await fetch(
          `/api/github/projects?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
          { credentials: "include" }
        );

        if (onRateLimitUpdate) {
          const remaining = parseInt(res.headers.get("x-ratelimit-remaining") || "5000");
          const reset = parseInt(res.headers.get("x-ratelimit-reset") || "0");
          onRateLimitUpdate(remaining, reset);
        }

        if (!res.ok) {
          throw new Error(`Error ${res.status}`);
        }

        const json = await res.json();
        if (!cancelled) {
          setData(json);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load projects");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchProjects();
    return () => { cancelled = true; };
  }, [owner, name, onRateLimitUpdate]);

  if (loading) {
    return (
      <div className="p-6 flex flex-col gap-4">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="bg-card border border-border rounded-xl p-4 animate-pulse">
            <div className="h-5 bg-muted rounded w-1/3 mb-3" />
            <div className="h-3 bg-muted rounded w-2/3 mb-4" />
            <div className="flex flex-col gap-2">
              {[...Array(3)].map((_, j) => (
                <div key={j} className="h-4 bg-muted rounded w-full" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
          {error}
        </div>
      </div>
    );
  }

  if (data?.scopeError) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground px-6">
        <AlertCircle className="w-10 h-10 mb-3 opacity-40" />
        <p className="text-sm font-medium mb-2">Additional permissions required</p>
        <p className="text-xs text-center max-w-sm">
          Projects v2 requires additional GitHub permissions. Grant the{" "}
          <code className="px-1.5 py-0.5 bg-card border border-border rounded text-xs font-mono">read:project</code>{" "}
          scope to view project boards.
        </p>
      </div>
    );
  }

  if (!data?.projects.length) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <LayoutGrid className="w-10 h-10 mb-3 opacity-30" />
        <p className="text-sm font-medium">No projects found</p>
        <p className="text-xs mt-1">This repository has no Projects v2 boards.</p>
        <a
          href={`https://github.com/${owner}/${name}/projects?type=beta`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 text-xs text-primary hover:text-primary/80 flex items-center gap-1 transition-colors"
        >
          <ExternalLink className="w-3 h-3" />
          Create a project on GitHub
        </a>
      </div>
    );
  }

  return (
    <div className="p-4 flex flex-col gap-4">
      {data.projects.map((project) => (
        <ProjectCard key={project.id} project={project} owner={owner} />
      ))}
    </div>
  );
}

function ProjectCard({ project, owner }: { project: Project; owner: string }) {
  const [expanded, setExpanded] = useState(!project.closed);

  // Group items by status
  const grouped = new Map<string, ProjectItem[]>();
  for (const item of project.items) {
    const existing = grouped.get(item.status) || [];
    existing.push(item);
    grouped.set(item.status, existing);
  }

  // Sort groups: put "No Status" last
  const sortedGroups = [...grouped.entries()].sort((a, b) => {
    if (a[0] === "No Status") return 1;
    if (b[0] === "No Status") return -1;
    return a[0].localeCompare(b[0]);
  });

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden transition-all">
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors"
      >
        {expanded ? (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground truncate">{project.title}</span>
            {project.closed && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted border border-border text-muted-foreground">
                Closed
              </span>
            )}
            <span className="text-xs text-muted-foreground">
              {project.items.length} item{project.items.length !== 1 ? "s" : ""}
            </span>
          </div>
          {project.description && (
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{project.description}</p>
          )}
        </div>
        <a
          href={project.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-muted-foreground hover:text-primary transition-colors shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </button>

      {/* Items grouped by status */}
      {expanded && project.items.length > 0 && (
        <div className="border-t border-border">
          {sortedGroups.map(([status, items]) => (
            <div key={status}>
              <div className="px-4 py-2 bg-muted/20 border-b border-border">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {status}
                </span>
                <span className="text-xs text-muted-foreground/60 ml-2">{items.length}</span>
              </div>
              {items.map((item) => (
                <ProjectItemRow key={item.id} item={item} />
              ))}
            </div>
          ))}
        </div>
      )}

      {expanded && project.items.length === 0 && (
        <div className="border-t border-border px-4 py-6 text-center text-xs text-muted-foreground">
          No items in this project
        </div>
      )}
    </div>
  );
}

function ProjectItemRow({ item }: { item: ProjectItem }) {
  const typeIcon =
    item.type === "PULL_REQUEST" ? (
      <GitPullRequest className="w-3.5 h-3.5" />
    ) : item.type === "ISSUE" ? (
      <Circle className="w-3.5 h-3.5" />
    ) : (
      <FileText className="w-3.5 h-3.5" />
    );

  const stateColor =
    item.state === "OPEN"
      ? "text-chart-5"
      : item.state === "CLOSED"
        ? "text-destructive"
        : item.state === "MERGED"
          ? "text-chart-4"
          : "text-muted-foreground";

  return (
    <div className="flex items-center gap-2 px-4 py-2 border-b border-border/50 last:border-b-0 hover:bg-muted/10 transition-colors">
      <span className={stateColor}>{typeIcon}</span>
      <span className="text-sm text-foreground truncate flex-1">{item.title}</span>
      {item.number && (
        <span className="text-xs text-muted-foreground shrink-0">#{item.number}</span>
      )}
      {item.state && (
        <span
          className={`text-[10px] px-1.5 py-0.5 rounded-full border shrink-0 ${
            item.state === "OPEN"
              ? "bg-chart-5/10 border-chart-5/30 text-chart-5"
              : item.state === "CLOSED"
                ? "bg-destructive/10 border-destructive/30 text-destructive"
                : item.state === "MERGED"
                  ? "bg-chart-4/10 border-chart-4/30 text-chart-4"
                  : "bg-muted border-border text-muted-foreground"
          }`}
        >
          {item.state.charAt(0) + item.state.slice(1).toLowerCase()}
        </span>
      )}
      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-muted-foreground hover:text-primary transition-colors shrink-0"
        >
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </div>
  );
}
