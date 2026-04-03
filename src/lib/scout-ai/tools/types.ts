export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface GitHubSearchResult {
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  url: string;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  topics: string[];
}

export interface GitHubRepoDetail extends GitHubSearchResult {
  license: string | null;
  openIssuesCount: number;
  lastCommitDate: string | null;
  createdAt: string;
  archived: boolean;
}

export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
}
