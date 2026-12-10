import type { RepoCardData } from "@/components/dashboard/repo-card";

/** Full shape of a project repo from the project detail API */
export interface ProjectRepoData {
  id: string;
  repoId: string;
  status: string;
  notes: string | null;
  sortOrder: number;
  repo: {
    id: string;
    /** See `RepoCardData.viewerId`. */
    viewerId?: string;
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

/** Shape of a project repo from the project detail API */
interface ProjectRepoShape {
  repo: {
    id: string;
    /** See `RepoCardData.viewerId`. */
    viewerId?: string;
    fullName: string;
    name: string;
    owner: string;
    description: string | null;
    language: string | null;
    stargazersCount: number;
    url: string;
  };
}

/** Shape of a scout suggestion from the chat API */
interface RepoSuggestionShape {
  repo: {
    githubId: number;
    fullName: string;
    name: string;
    owner: string;
    description: string | null;
    url: string;
    language: string | null;
    stargazersCount: number;
    forksCount: number;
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
    description: pr.repo.description,
    language: pr.repo.language,
    stargazersCount: pr.repo.stargazersCount,
    forksCount: 0,
    source: "manual",
    lastActivityAt: null,
    latestRelease: null,
    url: pr.repo.url,
    tags: [],
  };
}

/** Convert a RepoSuggestion to RepoCardData */
export function suggestionToCardData(s: RepoSuggestionShape): RepoCardData {
  return {
    id: `github:${s.repo.fullName}`,
    name: s.repo.name,
    owner: s.repo.owner,
    fullName: s.repo.fullName,
    description: s.repo.description,
    language: s.repo.language,
    stargazersCount: s.repo.stargazersCount,
    forksCount: s.repo.forksCount,
    source: "manual",
    lastActivityAt: null,
    latestRelease: null,
    url: s.repo.url,
    tags: [],
  };
}
