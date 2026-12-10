// The addresses of the file and file tree pages: /owner/repo/blob/branch/path.
// Branch and file names can have any character, and a branch can have slashes, so
// each name is escaped on its own. Only the slashes between folders stay as they are.

/** Which repo. A type alias, because Octokit does not take an interface as parameters. */
export type RepoAddress = { owner: string; repo: string };

/** Where in a repo's code a page is. An empty path is the top folder. */
export interface CodeAddress extends RepoAddress {
  branch: string;
  path?: string;
}

/** The address of a file ("blob") or folder ("tree"). */
export function codeHref(view: "blob" | "tree", { owner, repo, branch, path = "" }: CodeAddress) {
  const names = [branch, ...path.split("/").filter(Boolean)];
  return `/${owner}/${repo}/${view}/${names.map(encodeURIComponent).join("/")}`;
}

/**
 * The address of a file on GitHub. Unlike ours, it keeps the slashes in a branch name,
 * as the addresses that GitHub itself gives out do.
 */
export function gitHubFileUrl({ owner, repo, branch, path = "" }: CodeAddress) {
  const names = `${branch}/${path}`.split("/").map(encodeURIComponent).join("/");
  return `https://github.com/${owner}/${repo}/blob/${names}`;
}

/**
 * The branch and path in what follows "blob" or "tree" in an address, still escaped.
 * The branch is empty when the address has none. Null when a name is not escaped
 * correctly, so nothing can be there.
 */
export function parseCodeAddress(segments: string[]): { branch: string; path: string } | null {
  try {
    const [branch = "", ...path] = segments.map(decodeURIComponent);
    return { branch, path: path.filter(Boolean).join("/") };
  } catch {
    return null;
  }
}
