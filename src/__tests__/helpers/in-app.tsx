import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterContextProvider } from "@tanstack/react-router";
import { createShell } from "@/shell/shell";

/** For `render(..., { wrapper })`: the router and query cache that links need. */
export function inApp() {
  const { queryClient, router } = createShell();
  return function InApp({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <RouterContextProvider router={router}>{children}</RouterContextProvider>
      </QueryClientProvider>
    );
  };
}
