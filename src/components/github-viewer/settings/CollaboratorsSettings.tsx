"use client";

import { useState, useEffect } from "react";
import { Users, UserPlus, Trash2, Loader2 } from "lucide-react";
import type { CollaboratorChange, Collaborators, ErrorBody } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";

interface CollaboratorsSettingsProps {
  owner: string;
  name: string;
}

interface Collaborator {
  id: number;
  login: string;
  avatar_url: string;
  role_name: string;
  permissions: {
    admin: boolean;
    maintain: boolean;
    push: boolean;
    triage: boolean;
    pull: boolean;
  };
}

export function CollaboratorsSettings({
  owner,
  name,
}: CollaboratorsSettingsProps) {
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [newPermission, setNewPermission] = useState("push");
  const [removingId, setRemovingId] = useState<number | null>(null);

  // Raised to load the list again
  const [loadCount, setLoadCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function fetchCollaborators() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/github/repos/collaborators?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
          { credentials: "include" }
        );
        if (!res.ok) {
          const data: Partial<ErrorBody> = await res.json().catch(() => ({}));
          if (!cancelled) setError(data.error || `Error ${res.status}`);
          return;
        }
        const data: Collaborators = await res.json();
        if (!cancelled) setCollaborators(fromGitHub<Collaborator[]>(data.items));
      } catch {
        if (!cancelled) setError("Failed to load collaborators");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchCollaborators();
    return () => {
      cancelled = true;
    };
  }, [owner, name, loadCount]);

  const handleAdd = async () => {
    if (!newUsername.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/github/repos/collaborators", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          owner,
          repo: name,
          username: newUsername.trim(),
          permission: newPermission,
        } satisfies CollaboratorChange),
      });
      if (!res.ok) {
        const data: Partial<ErrorBody> = await res.json().catch(() => ({}));
        setError(data.error || `Error ${res.status}`);
        return;
      }
      setNewUsername("");
      setLoadCount((count) => count + 1);
    } catch {
      setError("Failed to add collaborator");
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (username: string, id: number) => {
    setRemovingId(id);
    setError(null);
    try {
      const res = await fetch(
        `/api/github/repos/collaborators?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}&username=${encodeURIComponent(username)}`,
        { method: "DELETE", credentials: "include" }
      );
      if (!res.ok) {
        const data: Partial<ErrorBody> = await res.json().catch(() => ({}));
        setError(data.error || `Error ${res.status}`);
        return;
      }
      setCollaborators((prev) => prev.filter((c) => c.id !== id));
    } catch {
      setError("Failed to remove collaborator");
    } finally {
      setRemovingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-2 py-2">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-12 bg-card rounded-lg animate-pulse"
            style={{ animationDelay: `${i * 0.05}s` }}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 mb-1">
        <Users className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-bold text-foreground">Collaborators</span>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-2 text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Add collaborator */}
      <div className="flex gap-2">
        <input
          type="text"
          value={newUsername}
          onChange={(e) => setNewUsername(e.target.value)}
          placeholder="GitHub username"
          className="flex-1 px-3 py-2 rounded-lg bg-card/50 border border-destructive/10 text-sm text-foreground focus:outline-none focus:border-primary/40"
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
        />
        <select
          value={newPermission}
          onChange={(e) => setNewPermission(e.target.value)}
          className="px-2 py-2 rounded-lg bg-card/50 border border-destructive/10 text-sm text-foreground focus:outline-none focus:border-primary/40"
        >
          <option value="pull">Read</option>
          <option value="triage">Triage</option>
          <option value="push">Write</option>
          <option value="maintain">Maintain</option>
          <option value="admin">Admin</option>
        </select>
        <button
          onClick={handleAdd}
          disabled={adding || !newUsername.trim()}
          className="flex items-center gap-1 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          {adding ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <UserPlus className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Collaborator list */}
      {collaborators.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-4">
          No collaborators found
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {collaborators.map((collab) => (
            <div
              key={collab.id}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-card/50 border border-destructive/10"
            >
              <img
                src={collab.avatar_url}
                alt={collab.login}
                className="w-6 h-6 rounded-full"
              />
              <span className="text-sm text-foreground flex-1 truncate">
                {collab.login}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary">
                {collab.role_name}
              </span>
              {collab.login !== owner && (
                <button
                  onClick={() => handleRemove(collab.login, collab.id)}
                  disabled={removingId === collab.id}
                  className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50"
                >
                  {removingId === collab.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
