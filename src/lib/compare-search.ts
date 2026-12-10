/** The compare page's query parameters, once anything unusable is taken out. */
export interface CompareSearch {
  /** The IDs of the repos to select, separated by commas. */
  repos?: string;
  /** A repo to add to them, as "owner/name". It doesn't have to be a saved one. */
  add?: string;
}

const GITHUB_REPO = /^[A-Za-z0-9][\w-]*\/(?!\.{1,2}$)[\w.-]+$/;

/** Only the first of a repeated parameter counts. */
function firstText(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first.trim() : "";
}

export function splitRepoIds(repos = ""): string[] {
  const ids = repos.split(",").map((id) => id.trim());
  return [...new Set(ids)].filter(Boolean);
}

/** Reads the parameters from the address, where anyone can write anything. */
export function parseCompareSearch(search: Record<string, unknown>): CompareSearch {
  const add = firstText(search.add);
  return {
    repos: splitRepoIds(firstText(search.repos)).join(",") || undefined,
    add: GITHUB_REPO.test(add) ? add : undefined,
  };
}
