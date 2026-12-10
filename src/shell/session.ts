import { queryOptions, useQuery } from "@tanstack/react-query";

export interface Session {
  expires: string;
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
  };
}

async function fetchSession(): Promise<Session | null> {
  const response = await fetch("/api/auth/session");
  if (!response.ok) throw new Error(`The session could not be checked (${response.status})`);
  const session: Session | null = await response.json();
  return session?.user?.id ? session : null;
}

/** The signed-in user's session, or null. Asked for again when the tab regains focus. */
export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: fetchSession,
  retry: false,
  refetchOnWindowFocus: "always",
});

type SessionState =
  | { data: Session; status: "authenticated" }
  | { data: null; status: "loading" | "unauthenticated" };

export function useSession(): SessionState {
  const { data, isPending } = useQuery(sessionQuery);
  if (data) return { data, status: "authenticated" };
  return { data: null, status: isPending ? "loading" : "unauthenticated" };
}

/** Submits one of the sign-in endpoint's forms, then opens the address it answers with. */
async function submitAuthForm(action: string) {
  const returnTo = window.location.href;
  const csrf = await fetch("/api/auth/csrf");
  if (!csrf.ok) throw new Error(`The request to ${action} could not be prepared (${csrf.status})`);
  const { csrfToken } = await csrf.json();
  const response = await fetch(`/api/auth/${action}`, {
    method: "POST",
    // Answer with the next address as JSON instead of redirecting this request to it.
    headers: { "X-Auth-Return-Redirect": "1" },
    body: new URLSearchParams({ csrfToken, callbackUrl: returnTo }),
  });
  if (!response.ok) throw new Error(`The request to ${action} failed (${response.status})`);
  const { url } = await response.json();
  window.location.assign(url ?? returnTo);
  // The browser does not reload the page when only the part after "#" would change.
  if ((url ?? returnTo).includes("#")) window.location.reload();
}

/** Leaves for the provider's sign-in page, which comes back to the current address. */
export const signIn = (provider: "github") => submitAuthForm(`signin/${provider}`);

/** Ends the session and loads the current address again, signed out. */
export const signOut = () => submitAuthForm("signout");
