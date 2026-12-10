import {
  queryOptions,
  type FetchQueryOptions,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { notFound, redirect, type ParsedLocation, type RegisteredRouter } from "@tanstack/react-router";
import type { GraphDataDTO } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";
import type { DashboardPageData } from "@/components/dashboard/dashboard-home";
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

/** What a page shows, from its own endpoint: `GET /api/pages/<page>?<params>`. */
async function fetchPage<T>(page: string, params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`/api/pages/${page}${query && `?${query}`}`);
  if (!response.ok) {
    throw new RequestError(`The page could not be loaded (${response.status})`, response.status);
  }
  return response.json();
}

function pageQuery<T>(page: string, params: Record<string, string> = {}) {
  return queryOptions({
    queryKey: ["page", page, params],
    queryFn: () => fetchPage<T>(page, params),
    retry: false,
  });
}

export const dashboardPage = pageQuery<DashboardPageData>("dashboard");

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
    if (statusOf(error) === 404) throw notFound();
    if (statusOf(error) !== 401) throw error;
    queryClient.setQueryData(sessionQuery.queryKey, null);
    throw redirect({ to: "/login", search: { callbackUrl: location.href } });
  }
}

/**
 * For `router.refresh()`: asks again for the data of the page on screen. If the
 * session has ended, the route guard runs again and sends the user to the login
 * page. After any other failure the page keeps the data it has.
 */
export async function refreshPage(
  queryClient: QueryClient,
  router: RegisteredRouter,
): Promise<void> {
  try {
    await queryClient.invalidateQueries({ queryKey: ["page"] }, { throwOnError: true });
  } catch (error) {
    if (statusOf(error) !== 401) return;
    queryClient.setQueryData(sessionQuery.queryKey, null);
    await router.invalidate();
  }
}
