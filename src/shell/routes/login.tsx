import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoginPage } from "@/components/login/login-page";
import { literalHref } from "../href";
import { returnPath } from "../return-path";
import { sessionQuery } from "../session";

// GitHub sign-in comes back to this page with its address unchanged, so this is
// also where a user who has just signed in goes on to the page they asked for.
export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { callbackUrl?: string } => ({
    callbackUrl: returnPath(search.callbackUrl),
  }),
  beforeLoad: async ({ context, search }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery);
    if (session) throw redirect({ href: literalHref(search.callbackUrl ?? "/") });
  },
  component: LoginPage,
});
