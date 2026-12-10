import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";
import type { RepoAddress } from "@/lib/repo-code-address";

/** What the pages of one repo get as `params`. */
export type RepoParams = Promise<RepoAddress>;

/** A GitHub client with the user's token. A user without one goes to the login page. */
export async function requireGitHubClient() {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) redirect("/login");
  const accessToken = await getGitHubAccessToken(session.user.id);
  if (!accessToken) redirect("/login");
  return createGitHubClient(accessToken);
}

/**
 * Renders what `loading` returns with `show`. Null leads to the not-found page. If loading
 * fails, for example because of a rate limit, a message says that `what` could not be loaded.
 */
export async function showPage<T extends object>(
  { owner, repo }: RepoAddress,
  what: string,
  loading: Promise<T | null>,
  show: (page: T) => ReactNode | Promise<ReactNode>,
) {
  const page = await loading.catch(() => "failed" as const);
  if (page === "failed") {
    return (
      <div className="text-center py-16">
        <h2 className="text-lg font-semibold text-neon-pink text-glow-pink mb-1">
          Failed to load {what}
        </h2>
        <p className="text-foreground-muted text-sm">
          Could not fetch {what} for {owner}/{repo}
        </p>
      </div>
    );
  }
  if (!page) notFound();
  return show(page);
}
