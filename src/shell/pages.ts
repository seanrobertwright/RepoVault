import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { notFound, redirect, type ParsedLocation, type RegisteredRouter } from "@tanstack/react-router";
import type { CollectionDetailPageData } from "@/components/collections/collection-detail-client";
import type { CollectionsPageData } from "@/components/collections/collections-client";
import type { ComparePageData } from "@/components/compare/types";
import type { DashboardPageData } from "@/components/dashboard/dashboard-home";
import type { ProjectDetailPageData } from "@/components/projects/project-detail-client";
import type { ProjectsPageData } from "@/components/projects/projects-client";
import type { AllReposPageData } from "@/components/repos/all-repos-client";
import type { RepoDetailPageData } from "@/components/repos/repo-detail-page";
import { sessionQuery } from "./session";

class SignedOutError extends Error {}
class MissingItemError extends Error {}

/**
 * What a page shows, from its own endpoint: `GET /api/pages/<page>`, or
 * `GET /api/pages/<page>/<id>` for the page of one item.
 */
function pageQuery<T>(page: string, id?: string) {
  const path = id === undefined ? page : `${page}/${encodeURIComponent(id)}`;
  return queryOptions({
    queryKey: ["page", path],
    queryFn: async (): Promise<T> => {
      const response = await fetch(`/api/pages/${path}`);
      if (response.status === 401) throw new SignedOutError("The session has ended");
      if (response.status === 404) throw new MissingItemError("There is no such item");
      if (!response.ok) throw new Error(`The page could not be loaded (${response.status})`);
      return response.json();
    },
    retry: false,
    // Every refresh gives the page a new object, as in Next.js, even when the data is
    // the same. That is what resets the state that useLoadedState() holds.
    structuralSharing: false,
  });
}

export const dashboardPage = pageQuery<DashboardPageData>("dashboard");
export const reposPage = pageQuery<AllReposPageData>("repos");
export const repoDetailPage = (id: string) => pageQuery<RepoDetailPageData>("repos", id);
export const collectionsPage = pageQuery<CollectionsPageData>("collections");
export const collectionDetailPage = (id: string) =>
  pageQuery<CollectionDetailPageData>("collections", id);
export const projectsPage = pageQuery<ProjectsPageData>("projects");
export const projectDetailPage = (id: string) => pageQuery<ProjectDetailPageData>("projects", id);
export const comparePage = pageQuery<ComparePageData>("compare");

/**
 * For a route's loader: fills the query cache with fresh page data. If the session
 * has ended, the user goes to the login page and comes back to `location`. If the
 * item is missing or belongs to another user, the not-found page shows.
 */
export async function loadPage<T>(
  queryClient: QueryClient,
  page: ReturnType<typeof pageQuery<T>>,
  location: ParsedLocation,
): Promise<void> {
  try {
    await queryClient.fetchQuery({ ...page, staleTime: 0 });
  } catch (error) {
    if (error instanceof MissingItemError) throw notFound();
    if (!(error instanceof SignedOutError)) throw error;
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
    if (error instanceof SignedOutError) queryClient.setQueryData(sessionQuery.queryKey, null);
    else if (!(error instanceof MissingItemError)) return;
    await router.invalidate();
  }
}
