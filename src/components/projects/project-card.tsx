"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Pin,
  Archive,
  MoreHorizontal,
  Pencil,
  Trash2,
  FolderKanban,
} from "lucide-react";

export interface ProjectCardData {
  id: string;
  name: string;
  description: string | null;
  isPinned: boolean;
  isArchived: boolean;
  repoCount: number;
  previewRepos: { name: string; language: string | null; fullName: string }[];
  updatedAt: string;
}

function timeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diff = now - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

interface ProjectCardProps {
  project: ProjectCardData;
  onUpdate: (id: string, data: Partial<ProjectCardData>) => void;
  onDelete: (id: string) => void;
}

export function ProjectCard({ project, onUpdate, onDelete }: ProjectCardProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener("mousedown", handleClick);
      return () => document.removeEventListener("mousedown", handleClick);
    }
  }, [menuOpen]);

  const handlePin = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const newPinned = !project.isPinned;
    onUpdate(project.id, { isPinned: newPinned });
    await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPinned: newPinned }),
    });
  };

  const handleArchive = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onUpdate(project.id, { isArchived: true });
    await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: true }),
    });
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setMenuOpen(false);
    if (!confirm(`Delete project "${project.name}"? This cannot be undone.`)) return;
    const res = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
    if (res.ok) {
      onDelete(project.id);
    }
  };

  const previewText =
    project.previewRepos.length > 0
      ? project.previewRepos.map((r) => r.name).join(", ")
      : null;

  return (
    <Link
      href={`/projects/${project.id}`}
      className="block group relative"
    >
      <div
        className={`h-full bg-card border border-destructive/20 rounded-xl p-5 transition-all duration-300 hover:shadow-[var(--glow-muted)] hover:border-primary/30 flex flex-col gap-3 ${
          project.isArchived ? "opacity-60" : ""
        }`}
      >
        {/* Header: icon + name + pin indicator */}
        <div className="flex items-start gap-3">
          <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-ring//10 shrink-0">
            <FolderKanban
              className="w-5 h-5 text-ring"
              style={{ filter: "drop-shadow(0 0 4px rgba(180,77,255,0.5))" }}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="text-foreground font-semibold text-base truncate group-hover:text-primary transition-colors">
                {project.name}
              </h3>
              {project.isPinned && (
                <Pin className="w-3.5 h-3.5 text-destructive shrink-0 fill-destructive" />
              )}
              {project.isArchived && (
                <span className="text-xs text-muted-foreground shrink-0">[Archived]</span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {project.repoCount} {project.repoCount === 1 ? "repo" : "repos"}
            </p>
          </div>
        </div>

        {/* Description */}
        {project.description && (
          <p className="text-sm text-muted-foreground line-clamp-2">
            {project.description}
          </p>
        )}

        {/* Preview repos */}
        {previewText && (
          <p className="text-xs text-muted-foreground/70 truncate">
            {previewText}
          </p>
        )}

        {/* Footer: updated time + actions */}
        <div className="mt-auto flex items-center justify-between pt-1">
          <span className="text-xs text-muted-foreground/60">
            Updated {timeAgo(project.updatedAt)}
          </span>

          {/* Quick actions */}
          <div className="flex items-center gap-1" onClick={(e) => e.preventDefault()}>
            <button
              onClick={handlePin}
              className={`p-1.5 rounded-md transition-colors ${
                project.isPinned
                  ? "text-destructive hover:bg-destructive//10"
                  : "text-muted-foreground hover:text-foreground hover:bg-foreground//10"
              }`}
              title={project.isPinned ? "Unpin" : "Pin"}
            >
              <Pin className={`w-3.5 h-3.5 ${project.isPinned ? "fill-current" : ""}`} />
            </button>

            <button
              onClick={handleArchive}
              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-foreground//10 transition-colors"
              title="Archive"
            >
              <Archive className="w-3.5 h-3.5" />
            </button>

            {/* More menu */}
            <div className="relative" ref={menuRef}>
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setMenuOpen(!menuOpen);
                }}
                className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-foreground//10 transition-colors"
                title="More actions"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 bottom-full mb-1 bg-card border border-destructive/30 rounded-lg shadow-[0_0_20px_rgba(0,0,0,0.5)] py-1 min-w-[120px] z-50">
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setMenuOpen(false);
                      router.push(`/projects/${project.id}`);
                    }}
                    className="flex items-center gap-2 w-full px-3 py-2 text-sm text-foreground hover:bg-foreground//10 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    onClick={handleDelete}
                    className="flex items-center gap-2 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive//10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
