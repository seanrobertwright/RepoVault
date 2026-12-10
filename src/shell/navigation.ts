import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { rootRouteId, useRouter as useTanStackRouter, useRouterState } from "@tanstack/react-router";
import { literalHref } from "./href";
import { refreshPage } from "./pages";
import { stringifySearch } from "./search-params";

interface NavigateOptions {
  scroll?: boolean;
}

/**
 * Opens pages by their address, for addresses that TanStack Router's typed links can't
 * express, such as a link from a notification. `refresh` asks again for the page's data.
 */
export function useRouter() {
  const router = useTanStackRouter();
  const queryClient = useQueryClient();
  return useMemo(() => {
    const go = (href: string, replace: boolean, { scroll = true }: NavigateOptions = {}) =>
      void router.navigate({ href: literalHref(href), replace, resetScroll: scroll });
    return {
      push: (href: string, options?: NavigateOptions) => go(href, false, options),
      replace: (href: string, options?: NavigateOptions) => go(href, true, options),
      refresh: () => void refreshPage(queryClient, router),
    };
  }, [router, queryClient]);
}

/**
 * The address of the page on screen. The router's own location already names the
 * next page while that page loads, and a component that is about to go away would
 * act on it: the dashboard writes its filters to whatever address it sees.
 */
function useShownAddress(
  select: (shown: { pathname: string; search: Record<string, unknown> }) => string,
) {
  return useRouterState({
    select: ({ matches, location }): string => {
      const page = matches.at(-1);
      // Only the root route matches an unknown address, and it does not know the path.
      const known = page && page.routeId !== rootRouteId;
      return select({
        // An index route's path ends in a slash, which the address bar does not show.
        pathname: known ? page.pathname.replace(/(.)\/$/, "$1") : location.pathname,
        search: known ? matches[0].search : location.search,
      });
    },
  });
}

/** The path of the page on screen. */
export const usePathname = () => useShownAddress(({ pathname }) => pathname);

/** The query parameters of the page on screen. */
export function useSearchParams() {
  const search = useShownAddress((shown) => stringifySearch(shown.search));
  return useMemo(() => new URLSearchParams(search), [search]);
}
