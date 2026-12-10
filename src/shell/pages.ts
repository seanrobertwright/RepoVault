import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { redirect, type ParsedLocation, type RegisteredRouter } from "@tanstack/react-router";
import type { DashboardPageData } from "@/components/dashboard/dashboard-home";
import { sessionQuery } from "./session";

class SignedOutError extends Error {}

/** What a page shows, from its own endpoint: `GET /api/pages/<page>`. */
function pageQuery<T>(page: string) {
  return queryOptions({
    queryKey: ["page", page],
    queryFn: async (): Promise<T> => {
      const response = await fetch(`/api/pages/${page}`);
      if (response.status === 401) throw new SignedOutError("The session has ended");
      if (!response.ok) throw new Error(`The page could not be loaded (${response.status})`);
      return response.json();
    },
    retry: false,
  });
}

export const dashboardPage = pageQuery<DashboardPageData>("dashboard");

/**
 * For a route's loader: fills the query cache with fresh page data. If the session
 * has ended, the user goes to the login page and comes back to `location`.
 */
export async function loadPage<T>(
  queryClient: QueryClient,
  page: ReturnType<typeof pageQuery<T>>,
  location: ParsedLocation,
): Promise<void> {
  try {
    await queryClient.fetchQuery({ ...page, staleTime: 0 });
  } catch (error) {
    if (!(error instanceof SignedOutError)) throw error;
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
    if (!(error instanceof SignedOutError)) return;
    queryClient.setQueryData(sessionQuery.queryKey, null);
    await router.invalidate();
  }
}
