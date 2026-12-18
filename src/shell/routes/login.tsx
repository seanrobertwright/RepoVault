import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoginPage } from "@/components/login/login-page";
import { literalHref } from "../href";
import { returnPath } from "../return-path";
import { sessionQuery } from "../session";

// A sign-in that fails comes back here with an error code. One that succeeds goes
// straight to the page it was asked for, and this page sends a user who is already
// signed in there too, unless GitHub refused their token and they need to sign in again.
export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { callbackUrl?: string; error?: string } => ({
    callbackUrl: returnPath(search.callbackUrl),
    // Why the last sign-in failed, as a code that the login card explains.
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  beforeLoad: async ({ context, search }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery);
    if (session && !session.githubReauthRequired) throw redirect({ href: literalHref(search.callbackUrl ?? "/") });
  },
  component: LoginPage,
});
