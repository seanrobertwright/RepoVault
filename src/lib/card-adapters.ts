import type { RepoCardData } from "@/components/dashboard/repo-card";
import type { ProjectPageLink, ScoutSuggestion } from "@/generated/api-types";

/** A repo on a project's page, from `GET /api/pages/projects/{id}`. */
export type ProjectRepoData = ProjectPageLink;

/** Shape of a project repo from the project detail API */
interface ProjectRepoShape {
  repo: {
    id: string;
    /** See `RepoCardData.viewerId`. */
    viewerId?: string;
    fullName: string;
    name: string;
    owner: string;
    description?: string | null;
    language?: string | null;
    stargazersCount: number;
    url: string;
  };
}

/** Convert a project repo data shape to RepoCardData */
export function projectRepoToCardData(pr: ProjectRepoShape): RepoCardData {
  return {
    id: pr.repo.id,
    viewerId: pr.repo.viewerId,
    name: pr.repo.name,
    owner: pr.repo.owner,
    fullName: pr.repo.fullName,
    description: pr.repo.description ?? null,
    language: pr.repo.language ?? null,
    stargazersCount: pr.repo.stargazersCount,
    forksCount: 0,
    source: "manual",
    lastActivityAt: null,
    latestRelease: null,
    url: pr.repo.url,
    tags: [],
  };
}

/** Convert one of Scout's suggestions (ScoutSuggestion) to RepoCardData */
export function suggestionToCardData(s: ScoutSuggestion): RepoCardData {
  return {
    id: `github:${s.repo.fullName}`,
    name: s.repo.name,
    owner: s.repo.owner,
    fullName: s.repo.fullName,
    description: s.repo.description ?? null,
    language: s.repo.language ?? null,
    stargazersCount: s.repo.stargazersCount,
    forksCount: s.repo.forksCount,
    source: "manual",
    lastActivityAt: null,
    latestRelease: null,
    url: s.repo.url,
    tags: [],
  };
}
