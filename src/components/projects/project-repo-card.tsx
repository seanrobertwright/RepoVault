"use client";

import { useState, useRef, useEffect } from "react";
import { Star, X } from "lucide-react";
import {
  ProjectStatusBadge,
  STATUS_CONFIG,
  type RepoStatus,
} from "./project-status-badge";
import { ProjectNotesEditor } from "./project-notes-editor";
import { ReadmePreview } from "./readme-preview";

export interface ProjectRepoData {
  id: string;
  repoId: string;
  status: string;
  notes: string | null;
  sortOrder: number;
  repo: {
    id: string;
    fullName: string;
    name: string;
    owner: string;
    description: string | null;
    language: string | null;
    stargazersCount: number;
    url: string;
    topics: string | null;
  };
}

interface ProjectRepoCardProps {
  projectId: string;
  projectRepo: ProjectRepoData;
  projectCount: number; // how many OTHER projects this repo is in
  justAdded?: boolean;
  onStatusChange: (repoId: string, status: RepoStatus) => void;
  onNotesSave: (repoId: string, notes: string) => void;
  onRemove: (repoId: string, previousStatus: string) => void;
  readOnly?: boolean;
}

export function ProjectRepoCard({
  projectId,
  projectRepo,
  projectCount,
  justAdded,
  onStatusChange,
  onNotesSave,
  onRemove,
  readOnly,
}: ProjectRepoCardProps) {
  const [statusOpen, setStatusOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { repo } = projectRepo;
  const status = projectRepo.status as RepoStatus;

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setStatusOpen(false);
      }
    }
    if (statusOpen) {
      document.addEventListener("mousedown", handleClick);
      return () => document.removeEventListener("mousedown", handleClick);
    }
  }, [statusOpen]);

  const handleNotesSave = async (notes: string) => {
    onNotesSave(repo.id, notes);
    await fetch(`/api/projects/${projectId}/repos/${repo.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    });
  };

  return (
    <div
      className={`relative bg-[#16162a] border border-[#2a2a3e] rounded-xl p-4 flex flex-col gap-3 transition-all duration-300 hover:border-[#b44dff]/30 ${
        justAdded ? "animate-[addFlash_1s_ease-out]" : ""
      }`}
    >
      {/* Remove button */}
      {!readOnly && (
        <button
          onClick={() => onRemove(repo.id, projectRepo.status)}
          className="absolute top-3 right-3 p-1 rounded-md text-[#8888aa]/50 hover:text-[#ff2d95] hover:bg-[#ff2d95]/10 transition-colors"
          title="Remove from project"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Header: repo name + stars */}
      <div className="flex items-start gap-2 pr-6">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-[#e0e0ff] truncate">
            {repo.fullName}
          </h3>
          {repo.description && (
            <p className="text-xs text-[#8888aa] line-clamp-2 mt-0.5">
              {repo.description}
            </p>
          )}
        </div>
      </div>

      {/* Meta row: stars, language, status badge */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1 text-xs text-[#8888aa]">
          <Star className="w-3 h-3 fill-[#f0c000] text-[#f0c000]" />
          {repo.stargazersCount.toLocaleString()}
        </span>

        {repo.language && (
          <span className="px-2 py-0.5 rounded-full text-xs bg-[#1a1a2e] text-[#8888aa] border border-[#2a2a3e]">
            {repo.language}
          </span>
        )}

        {/* Status badge with dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button onClick={() => !readOnly && setStatusOpen(!statusOpen)} className={readOnly ? "cursor-default" : ""}>
            <ProjectStatusBadge status={status} />
          </button>

          {statusOpen && (
            <div className="absolute left-0 top-full mt-1 bg-[#16162a] border border-[#2a2a3e] rounded-lg shadow-[0_0_20px_rgba(0,0,0,0.5)] py-1 min-w-[140px] z-50">
              {(Object.keys(STATUS_CONFIG) as RepoStatus[]).map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    onStatusChange(repo.id, s);
                    setStatusOpen(false);
                  }}
                  className={`flex items-center gap-2 w-full px-3 py-1.5 text-xs hover:bg-[#e0e0ff]/10 transition-colors ${
                    s === status ? "text-[#e0e0ff]" : "text-[#8888aa]"
                  }`}
                >
                  <span>{STATUS_CONFIG[s].emoji}</span>
                  {STATUS_CONFIG[s].label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Multi-project badge */}
        {projectCount > 0 && (
          <span
            className="px-2 py-0.5 rounded-full text-xs bg-[#b44dff]/10 text-[#b44dff] border border-[#b44dff]/20 cursor-help"
            title={`This repo is in ${projectCount} other project${projectCount > 1 ? "s" : ""}`}
          >
            In {projectCount + 1} projects
          </span>
        )}
      </div>

      {/* Notes editor */}
      {!readOnly && (
        <ProjectNotesEditor notes={projectRepo.notes} onSave={handleNotesSave} />
      )}
      {readOnly && projectRepo.notes && (
        <p className="text-xs text-[#8888aa] italic whitespace-pre-wrap">{projectRepo.notes}</p>
      )}

      {/* README preview */}
      <ReadmePreview owner={repo.owner} name={repo.name} repoId={repo.id} />

      {/* Add flash animation style */}
      {justAdded && (
        <style>{`
          @keyframes addFlash {
            0% { box-shadow: 0 0 20px rgba(57, 255, 20, 0.4); border-color: rgba(57, 255, 20, 0.5); }
            100% { box-shadow: none; border-color: rgba(42, 42, 62, 1); }
          }
        `}</style>
      )}
    </div>
  );
}
