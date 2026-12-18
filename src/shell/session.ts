import { queryOptions, useQuery } from "@tanstack/react-query";
import type { Session } from "@/generated/api-types";
import { returnPath } from "./return-path";

export type { Session };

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

/**
 * The page to come back to after signing in: the one the login page was asked to
 * return to, or else the page on screen. The server checks it again.
 */
function pageToReturnTo(): string {
  const { pathname, search, hash } = window.location;
  if (pathname === "/login") {
    return returnPath(new URLSearchParams(search).get("callbackUrl")) ?? "/";
  }
  return returnPath(pathname + search + hash) ?? "/";
}

/** Whether this is the desktop app, which signs in through the system browser. */
export function isDesktop(): boolean {
  return Boolean(window.__TAURI_INTERNALS__);
}

/**
 * The address that starts GitHub sign-in and comes back to `page`. In the desktop app,
 * that is the login page, which signs in through the system browser.
 */
export function signInAddress(page = pageToReturnTo()): string {
  const search = new URLSearchParams({ callbackUrl: page });
  return isDesktop() ? `/login?${search}` : `/api/auth/signin/github?${search}`;
}

/** Leaves for GitHub's sign-in page, which comes back to the page asked for. */
export function signIn(provider: "github") {
  void provider;
  window.location.assign(signInAddress());
}

/** Ends the session on the server, then opens the login page. */
export async function signOut() {
  const response = await fetch("/api/auth/signout", { method: "POST" });
  if (!response.ok) throw new Error(`Signing out failed (${response.status})`);
  window.location.assign(new URL("/login", window.location.href).href);
}
