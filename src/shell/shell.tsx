import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { GlowProvider } from "@/components/providers/glow-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { routeTree } from "./routeTree.gen";
import { parseSearch, stringifySearch } from "./search-params";
import { ErrorState, NotFoundState, PendingState } from "./states";

function createShellRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    parseSearch,
    stringifySearch,
    scrollRestoration: true,
    // Coming back to a page waits for its data instead of showing the last visit's.
    defaultStaleReloadMode: "blocking",
    defaultPendingComponent: PendingState,
    defaultErrorComponent: ErrorState,
    defaultNotFoundComponent: NotFoundState,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createShellRouter>;
  }
}

export function createShell() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
      },
    },
  });
  return { queryClient, router: createShellRouter(queryClient) };
}

export function Shell({ queryClient, router }: ReturnType<typeof createShell>) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <GlowProvider>
          <RouterProvider router={router} />
        </GlowProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
