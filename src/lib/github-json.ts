import type { GitHubJson } from "@/generated/api-types";

/**
 * One of GitHub's own objects, which the API passes on as GitHub sent it, in the shape
 * the UI reads. Nothing checks that shape: it is GitHub's REST API's.
 */
export function fromGitHub<T>(json: GitHubJson): T {
  return json as unknown as T;
}
