/** How many repos can be compared at once. The compare API has the same limit. */
export const MAX_COMPARED_REPOS = 4;

export interface CompareRepoData {
  id: string;
  name: string;
  owner: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  openIssuesCount: number;
  isArchived: boolean;
  isFork: boolean;
  source: string;
  url: string;
  homepage: string | null;
  lastActivityAt: string | null;
  latestRelease: string | null;
  latestReleaseAt: string | null;
  createdAt: string;
}

export interface SavedComparison {
  id: string;
  title: string | null;
  repoIds: string[];
  repos: { id: string; name: string; owner: string; fullName: string }[];
  createdAt: string;
}

/**
 * What the compare page needs from the database, which `GET /api/pages/compare`
 * returns. Its other props come from the address.
 */
export interface ComparePageData {
  allRepos: CompareRepoData[];
  savedComparisons: SavedComparison[];
  /** When the newest of the repos was last updated, or null when there are none. */
  dataAsOf: string | null;
}
