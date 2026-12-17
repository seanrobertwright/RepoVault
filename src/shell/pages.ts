import {
  queryOptions,
  type FetchQueryOptions,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { notFound, redirect, type ParsedLocation, type RegisteredRouter } from "@tanstack/react-router";
import type { GraphDataDTO } from "@/lib/graph/graph-data";
import type { CollectionDetailPageData } from "@/components/collections/collection-detail-client";
import type { CollectionsPageData } from "@/components/collections/collections-client";
import type { ComparePageData } from "@/components/compare/types";
import type { DashboardPageData } from "@/components/dashboard/dashboard-home";
import type { ProjectDetailPageData } from "@/components/projects/project-detail-client";
import type { ProjectsPageData } from "@/components/projects/projects-client";
import type { NewPullRequestPageData } from "@/components/pulls/new-pull-request-page";
import type { AllReposPageData } from "@/components/repos/all-repos-client";
import type { RepoDetailPageData } from "@/components/repos/repo-detail-page";
import type { RepoBranchesPageData } from "@/components/viewer/repo-branches";
import type { RepoCommitsPageData } from "@/components/viewer/repo-commits";
import type { RepoFilePageData } from "@/components/viewer/repo-file";
import type { RepoOverviewPageData } from "@/components/viewer/repo-overview";
import type { RepoAddress } from "@/lib/repo-code-address";
import { RequestError } from "@/lib/request-error";
import { sessionQuery } from "./session";

/** The status the server answered with, when that is why loading failed. */
const statusOf = (error: unknown) =>
  error instanceof RequestError ? error.status : undefined;

/**
 * GitHub refused the user's token. The user is still signed in to RepoVault, and the
 * session now says so, which shows the banner that asks them to sign in again.
 */
const needsGitHubAgain = (error: unknown) =>
  error instanceof RequestError && error.code === "github_reauth_required";

const isSignedOut = (error: unknown) => statusOf(error) === 401 && !needsGitHubAgain(error);

/** GitHub answers 410 for an issue that was deleted. */
const isMissing = (error: unknown) => statusOf(error) === 404 || statusOf(error) === 410;

/** What a page shows, from its own endpoint: `GET /api/pages/<page>?<params>`. */
async function fetchPage<T>(page: string, params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`/api/pages/${page}${query && `?${query}`}`);
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const code =
      typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
        ? body.error
        : undefined;
    throw new RequestError(`The page could not be loaded (${response.status})`, response.status, code);
  }
  return response.json();
}

function pageQuery<T>(page: string, params: Record<string, string> = {}) {
  return queryOptions({
    queryKey: ["page", page, params],
    queryFn: () => fetchPage<T>(page, params),
    retry: false,
    // Every refresh gives the page a new object, even when the data is
    // the same. That is what resets the state that useLoadedState() holds.
    structuralSharing: false,
  });
}

/** The page of one item, from `GET /api/pages/<page>/<id>`. */
const itemQuery = <T>(page: string, id: string) => pageQuery<T>(`${page}/${encodeURIComponent(id)}`);

export const dashboardPage = pageQuery<DashboardPageData>("dashboard");
export const reposPage = pageQuery<AllReposPageData>("repos");
export const repoDetailPage = (id: string) => itemQuery<RepoDetailPageData>("repos", id);
export const collectionsPage = pageQuery<CollectionsPageData>("collections");
export const collectionDetailPage = (id: string) =>
  itemQuery<CollectionDetailPageData>("collections", id);
export const projectsPage = pageQuery<ProjectsPageData>("projects");
export const projectDetailPage = (id: string) => itemQuery<ProjectDetailPageData>("projects", id);
export const comparePage = pageQuery<ComparePageData>("compare");

export const newPullRequestPage = ({ owner, repo }: RepoAddress) =>
  pageQuery<NewPullRequestPageData>("viewer/new-pull-request", { owner, repo });

export const repoOverviewPage = ({ owner, repo }: RepoAddress) =>
  pageQuery<RepoOverviewPageData>("viewer/overview", { owner, repo });

export const repoBranchesPage = ({ owner, repo }: RepoAddress) =>
  pageQuery<RepoBranchesPageData>("viewer/branches", { owner, repo });

export const repoCommitsPage = ({ owner, repo }: RepoAddress, path?: string) =>
  pageQuery<RepoCommitsPageData>("viewer/commits", { owner, repo, ...(path && { path }) });

export const repoGraphPage = ({ owner, repo }: RepoAddress) =>
  pageQuery<GraphDataDTO>("viewer/graph", { owner, repo });

/** A file, with its text colored in the browser. */
export const repoFilePage = ({ owner, repo }: RepoAddress, branch: string, path: string) =>
  queryOptions({
    queryKey: ["page", "viewer/file", { owner, repo, branch, path }],
    queryFn: async () => {
      const file = await fetchPage<RepoFilePageData>("viewer/file", { owner, repo, branch, path });
      if (file.type !== "file" || file.content === null) return { file, highlightedHtml: "" };
      const { getLanguageFromPath, highlightCode } = await import("@/lib/shiki");
      return { file, highlightedHtml: await highlightCode(file.content, getLanguageFromPath(path)) };
    },
    retry: false,
  });

/**
 * For a route's loader: fills the query cache with page data, which is fresh unless
 * the query has its own `staleTime`, and returns it. A missing item shows the
 * not-found page. If the session has ended, the user goes to the login page and
 * comes back to `location`.
 */
export async function loadPage<T, K extends QueryKey>(
  queryClient: QueryClient,
  page: FetchQueryOptions<T, Error, T, K>,
  location: ParsedLocation,
): Promise<T> {
  try {
    return await queryClient.fetchQuery({ staleTime: 0, ...page });
  } catch (error) {
    if (isMissing(error)) throw notFound();
    if (needsGitHubAgain(error)) void queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
    if (!isSignedOut(error)) throw error;
    queryClient.setQueryData(sessionQuery.queryKey, null);
    throw redirect({ to: "/login", search: { callbackUrl: location.href } });
  }
}

/**
 * For `router.refresh()`: asks again for the data of the page on screen. If the
 * session has ended or the item is gone, the route runs again, which opens the login
 * page or the not-found page. After any other failure the page keeps the data it has.
 */
export async function refreshPage(
  queryClient: QueryClient,
  router: RegisteredRouter,
): Promise<void> {
  try {
    await queryClient.invalidateQueries({ queryKey: ["page"] }, { throwOnError: true });
  } catch (error) {
    if (needsGitHubAgain(error)) void queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
    if (isSignedOut(error)) queryClient.setQueryData(sessionQuery.queryKey, null);
    else if (!isMissing(error)) return;
    await router.invalidate();
  }
}
