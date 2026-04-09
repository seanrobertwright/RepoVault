// src/components/dnd/types.ts
import type { RepoCardData } from "@/components/dashboard/repo-card";

export interface RepoDragData {
  type: "repo-card";
  repoId: string;
  fullName: string;
  name: string;
  owner: string;
  stargazersCount: number;
  source: "dashboard" | "repos" | "trending" | "scout";
  isExternal: boolean;
}

export interface DropTarget {
  type: "collection" | "project" | "security";
  id?: string;
  name?: string;
}

export const DROPPABLE_IDS = {
  collectionParent: "drop-collection-parent",
  projectParent: "drop-project-parent",
  security: "drop-security",
  collection: (id: string) => `drop-collection-${id}`,
  project: (id: string) => `drop-project-${id}`,
} as const;

export function parseDroppableId(id: string): DropTarget | null {
  if (id === DROPPABLE_IDS.collectionParent) return { type: "collection" };
  if (id === DROPPABLE_IDS.projectParent) return { type: "project" };
  if (id === DROPPABLE_IDS.security) return { type: "security" };
  if (id.startsWith("drop-collection-")) return { type: "collection", id: id.replace("drop-collection-", "") };
  if (id.startsWith("drop-project-")) return { type: "project", id: id.replace("drop-project-", "") };
  return null;
}

export function buildRepoDragData(repo: RepoCardData, source: RepoDragData["source"]): RepoDragData {
  return {
    type: "repo-card",
    repoId: repo.id,
    fullName: repo.fullName,
    name: repo.name,
    owner: repo.owner,
    stargazersCount: repo.stargazersCount,
    source,
    // Trending/Scout pages use "github:{fullName}" as synthetic IDs for non-DB repos
    isExternal: repo.id.startsWith("github:"),
  };
}
