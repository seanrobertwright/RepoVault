/**
 * withGitHubToken — silent 401 refresh wrapper, for the classifier's GitHub requests.
 *
 * Reads `access_token` from the user's GitHub `Account` row, invokes the
 * caller-provided `fn`, and — only if `fn` throws `GitHubUnauthorizedError`
 * and a `refresh_token` is available — POSTs to GitHub's OAuth endpoint,
 * updates the Account row, and retries `fn` exactly once with the new token.
 *
 * Note: GitHub OAuth apps do not emit refresh tokens by default; this code
 * path is inert for most users but ships because the failure mode otherwise
 * is a cryptic "sync failed" after long-lived tokens expire.
 */
import { prisma } from "@/lib/prisma";
import { GitHubUnauthorizedError } from "@/lib/github-cache";

export interface RefreshedToken {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
}

export async function refreshGitHubToken(
  refreshToken: string
): Promise<RefreshedToken> {
  const clientId = process.env.GITHUB_ID ?? process.env.GITHUB_CLIENT_ID;
  const clientSecret =
    process.env.GITHUB_SECRET ?? process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("GITHUB_ID / GITHUB_SECRET not configured");
  }
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });
  if (!res.ok) {
    throw new Error(`GitHub token refresh failed: ${res.status}`);
  }
  const json = (await res.json()) as RefreshedToken & { error?: string };
  if (json.error) {
    throw new Error(`GitHub token refresh error: ${json.error}`);
  }
  if (!json.access_token) {
    throw new Error("GitHub token refresh returned no access_token");
  }
  return json;
}

export async function withGitHubToken<T>(
  userId: string,
  fn: (token: string) => Promise<T>
): Promise<T> {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "github" },
  });
  if (!account?.access_token) {
    throw new Error("No GitHub account linked");
  }

  try {
    return await fn(account.access_token);
  } catch (err) {
    if (!(err instanceof GitHubUnauthorizedError)) throw err;
    if (!account.refresh_token) throw err;

    const refreshed = await refreshGitHubToken(account.refresh_token);
    await prisma.account.update({
      where: { id: account.id },
      data: {
        access_token: refreshed.access_token,
        refresh_token: refreshed.refresh_token ?? account.refresh_token,
        expires_at: refreshed.expires_in
          ? Math.floor(Date.now() / 1000) + refreshed.expires_in
          : null,
      },
    });
    return await fn(refreshed.access_token);
  }
}
