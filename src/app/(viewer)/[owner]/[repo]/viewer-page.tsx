import { redirect } from "next/navigation";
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

/** Shown when GitHub could not be asked, for example because of a rate limit. */
export function FailedToLoad({ what, repo }: { what: string; repo: string }) {
  return (
    <div className="text-center py-16">
      <h2 className="text-lg font-semibold text-neon-pink text-glow-pink mb-1">
        Failed to load {what}
      </h2>
      <p className="text-foreground-muted text-sm">
        Could not fetch {what} for {repo}
      </p>
    </div>
  );
}
