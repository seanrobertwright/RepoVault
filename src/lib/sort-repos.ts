import type { RepoCardData } from "@/components/dashboard/repo-card";

export type SortOption =
  | "name-asc"
  | "name-desc"
  | "stars"
  | "forks"
  | "activity";

export const SORT_LABELS: Record<SortOption, string> = {
  "name-asc": "Name (A-Z)",
  "name-desc": "Name (Z-A)",
  stars: "Stars",
  forks: "Forks",
  activity: "Activity",
};

export function sortRepos(
  repos: RepoCardData[],
  sort: SortOption
): RepoCardData[] {
  return [...repos].sort((a, b) => {
    switch (sort) {
      case "name-asc":
        return a.name.localeCompare(b.name);
      case "name-desc":
        return b.name.localeCompare(a.name);
      case "stars":
        return b.stargazersCount - a.stargazersCount;
      case "forks":
        return b.forksCount - a.forksCount;
      case "activity": {
        const aTime = a.lastActivityAt
          ? new Date(a.lastActivityAt).getTime()
          : 0;
        const bTime = b.lastActivityAt
          ? new Date(b.lastActivityAt).getTime()
          : 0;
        return bTime - aTime;
      }
    }
  });
}
