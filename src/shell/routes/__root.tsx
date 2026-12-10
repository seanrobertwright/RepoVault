import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet, redirect } from "@tanstack/react-router";
import { PaletteProvider } from "@/components/command-palette/palette-provider";
import { KeyboardShortcutsModal } from "@/components/layout/keyboard-shortcuts-modal";
import { sessionQuery } from "../session";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // Every address except the login page needs a session, known page or not.
  beforeLoad: async ({ context, location, matches }) => {
    if (matches.some((match) => match.routeId === "/login")) return;
    const session = await context.queryClient.ensureQueryData(sessionQuery);
    if (!session) throw redirect({ to: "/login", search: { callbackUrl: location.href } });
  },
  component: RootLayout,
});

function RootLayout() {
  return (
    <PaletteProvider>
      <Outlet />
      <KeyboardShortcutsModal />
    </PaletteProvider>
  );
}
