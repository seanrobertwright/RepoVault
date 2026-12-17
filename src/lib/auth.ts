import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Sign-in belongs to the Rust backend (`crates/server/src/sign_in.rs`). It sets this
 * cookie and keeps the SHA-256 hash of its value in `auth_session`. The handlers that
 * are still in TypeScript read the same table, so one cookie works on both backends.
 */
export const SESSION_COOKIE = "repovault_session";

/**
 * The error code of a request that needs GitHub when GitHub has refused the stored
 * token, or there is none. The UI then asks the user to sign in with GitHub again.
 */
export const GITHUB_REAUTH_REQUIRED = "github_reauth_required";

export interface SessionWithToken {
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
  };
  accessToken?: string;
  expires: string;
}

interface SessionRow {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  expires: string;
}

/** The value of the session cookie in the request being handled, if it has one. */
async function sessionToken(): Promise<string | null> {
  const cookie = (await headers()).get("cookie") ?? "";
  for (const pair of cookie.split(";")) {
    const separator = pair.indexOf("=");
    if (separator > 0 && pair.slice(0, separator).trim() === SESSION_COOKIE) {
      const value = pair.slice(separator + 1).trim();
      return value || null;
    }
  }
  return null;
}

/**
 * The signed-in user of the request being handled, or null. Only reads: the Rust
 * backend renews sessions, on the `GET /api/auth/session` that the UI sends when it
 * starts and whenever its tab regains focus.
 */
export async function auth(): Promise<SessionWithToken | null> {
  const token = await sessionToken();
  if (!token) return null;
  const hash = createHash("sha256").update(token).digest("hex");
  // SQLite compares the stored ISO text as a time, so no date is read here.
  const rows = await prisma.$queryRaw<SessionRow[]>`
    SELECT u.id, u.name, u.email, u.image, s.expires_at AS expires
    FROM auth_session s JOIN "User" u ON u.id = s.user_id
    WHERE s.token_hash = ${hash} AND julianday(s.expires_at) > julianday('now')`;
  const row = rows[0];
  if (!row) return null;
  return {
    expires: row.expires,
    user: { id: row.id, name: row.name, email: row.email, image: row.image },
  };
}

/**
 * Require a signed-in user with an ID. Returns the session, without the GitHub
 * access token, or throws a 401 Response that the route handler must catch and
 * return. Use requireAuthWithToken when the handler needs the token.
 */
export async function requireAuth(): Promise<SessionWithToken> {
  const session = await auth();
  if (!session?.user?.id) {
    throw NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return session;
}

/** The answer to a request that needs GitHub when there is no GitHub token to use. */
export function githubReauthRequired(): NextResponse {
  return NextResponse.json({ error: GITHUB_REAUTH_REQUIRED }, { status: 401 });
}

/**
 * Like requireAuth, and also gets the user's GitHub token. Without one, throws the
 * `github_reauth_required` answer, which leaves the user signed in.
 */
export async function requireAuthWithToken(): Promise<SessionWithToken> {
  const session = await requireAuth();
  const token = await getGitHubAccessToken(session.user.id);
  if (!token) throw githubReauthRequired();
  session.accessToken = token;
  return session;
}

/**
 * Fetch the GitHub access token for a user directly from the Account table.
 * Server-only — never expose this value to the client. This is the sole
 * mechanism API routes and server pages should use to obtain the token.
 */
export async function getGitHubAccessToken(userId: string): Promise<string | null> {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "github" },
    select: { access_token: true },
  });
  return account?.access_token || null;
}

/**
 * Forgets a token that GitHub answered with a `401`, for every account that holds it.
 * The user keeps their data and their session, and signs in with GitHub again to get a
 * new token. A `403` or `404` is about one repo, so it never comes here.
 */
export async function forgetGitHubToken(token: string): Promise<void> {
  await prisma.account.updateMany({
    where: { provider: "github", access_token: token },
    data: { access_token: null },
  });
}
