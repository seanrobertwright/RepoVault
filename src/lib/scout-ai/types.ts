export interface RepoSuggestion {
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
  why: string;
  relevanceScore: number;
  relevantFeatures: string[];
}

export interface ScoutResponse {
  message: string;
  suggestions: RepoSuggestion[];
  followUpQuestion?: string;
}

export interface UserContext {
  repos: Array<{
    fullName: string;
    language: string | null;
    tags: string[];
    source: string;
  }>;
  feedback?: Array<{ repoFullName: string; feedback: 'up' | 'down' }>;
  recentlyViewed?: string[];   // fullNames of recently viewed/starred/compared repos
}
