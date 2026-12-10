import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { notFound, redirect, type ParsedLocation, type RegisteredRouter } from "@tanstack/react-router";
import type { DashboardPageData } from "@/components/dashboard/dashboard-home";
import type { NewPullRequestPageData } from "@/components/pulls/new-pull-request-page";
import { sessionQuery } from "./session";

class PageError extends Error {
  constructor(readonly status: number) {
    super(`The page could not be loaded (${status})`);
  }
}

/** The status the server answered with, when that is why loading failed. */
const statusOf = (error: unknown) => (error instanceof PageError ? error.status : undefined);

/** What a page shows, from its own endpoint: `GET /api/pages/<page>?<params>`. */
function pageQuery<T>(page: string, params: Record<string, string> = {}) {
  return queryOptions({
    queryKey: ["page", page, params],
    queryFn: async (): Promise<T> => {
      const query = new URLSearchParams(params).toString();
      const response = await fetch(`/api/pages/${page}${query && `?${query}`}`);
      if (!response.ok) throw new PageError(response.status);
      return response.json();
    },
    retry: false,
  });
}

export const dashboardPage = pageQuery<DashboardPageData>("dashboard");

interface RepoAddress {
  owner: string;
  repo: string;
}

export const newPullRequestPage = ({ owner, repo }: RepoAddress) =>
  pageQuery<NewPullRequestPageData>("viewer/new-pull-request", { owner, repo });

/**
 * For a route's loader: fills the query cache with fresh page data. A missing item
 * shows the not-found page. If the session has ended, the user goes to the login page
 * and comes back to `location`.
 */
export async function loadPage<T>(
  queryClient: QueryClient,
  page: ReturnType<typeof pageQuery<T>>,
  location: ParsedLocation,
): Promise<void> {
  try {
    await queryClient.fetchQuery({ ...page, staleTime: 0 });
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
