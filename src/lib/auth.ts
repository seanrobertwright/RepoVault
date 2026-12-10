import { NextResponse } from "next/server";
import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";

/**
 * Restrict who may sign in. When AUTH_ALLOWED_GITHUB_LOGINS is set (comma-separated
 * GitHub usernames and/or numeric IDs), only those identities may authenticate.
 * This MUST be set before exposing the instance beyond localhost — NextAuth's GitHub
 * provider otherwise admits any GitHub account, which would defeat the single-user model.
 * Unset/empty = allow all (safe default for local-only development).
 */
function isSignInAllowed(login: string | undefined, githubId: string | undefined): boolean {
  const raw = process.env.AUTH_ALLOWED_GITHUB_LOGINS?.trim();
  if (!raw) return true;
  const allowed = raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.length === 0) return true;
  return (
    (login ? allowed.includes(login.toLowerCase()) : false) ||
    (githubId ? allowed.includes(githubId.toLowerCase()) : false)
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  trustHost: true,
  adapter: PrismaAdapter(prisma),
  providers: [
    GitHub({
      clientId: process.env.GITHUB_ID!,
      clientSecret: process.env.GITHUB_SECRET!,
      // GitHub now sends iss=https://github.com/login/oauth in callbacks.
      // @auth/core falls back to "https://authjs.dev" as issuer which mismatches.
      issuer: "https://github.com/login/oauth",
      authorization: {
        params: {
          scope: "read:user user:follow repo read:discussion read:org workflow",
          prompt: "consent",
        },
      },
    }),
  ],
  session: {
    strategy: "database",
  },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      // Enforce the single-user allowlist before anything else.
      const login = (profile as { login?: string } | undefined)?.login;
      if (account?.provider === "github" && !isSignInAllowed(login, account.providerAccountId)) {
        console.warn(
          `[auth] Denied sign-in for GitHub identity "${login ?? account.providerAccountId ?? "unknown"}" — not in AUTH_ALLOWED_GITHUB_LOGINS`
        );
        return false;
      }
      // Update the stored access token & scope on every sign-in
      // so new OAuth scopes take effect immediately
      if (account?.provider === "github" && account.access_token && user.id) {
        await prisma.account.updateMany({
          where: {
            userId: user.id,
            provider: "github",
          },
          data: {
            access_token: account.access_token,
            scope: account.scope ?? undefined,
          },
        });
      }
      return true;
    },
    async session({ session, user }) {
      // /api/auth/session sends this object to the browser, where any script or
      // extension can read it. List the fields by name: `session` and `user` are
      // whole database rows, so passing them on would expose the session token
      // and any column added later. The GitHub access token stays out for the
      // same reason (HARD-08). Server code gets it from
      // getGitHubAccessToken(userId).
      return {
        expires: session.expires,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        },
      };
    },
  },
  events: {
    async createUser({ user }) {
      // After creating a user via OAuth, store their GitHub ID
      // The profile info comes from the account linkage, so we
      // look up the account to get the providerAccountId
      const account = await prisma.account.findFirst({
        where: {
          userId: user.id!,
          provider: "github",
        },
      });

      if (account) {
        await prisma.user.update({
          where: { id: user.id! },
          data: { githubId: account.providerAccountId },
        });
      }
    },
  },
});

// Extend the session type to include our accessToken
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

/**
 * Require a signed-in user with an ID. Returns the session, without the GitHub
 * access token, or throws a 401 Response that the route handler must catch and
 * return. Use requireAuthWithToken when the handler needs the token.
 */
export async function requireAuth(): Promise<SessionWithToken> {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    throw NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return session;
}

export async function requireAuthWithToken(): Promise<SessionWithToken> {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    throw NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const token = await getGitHubAccessToken(session.user.id);
  if (!token) {
    throw NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  session.accessToken = token;
  return session;
}

/**
 * Fetch the GitHub access token for a user directly from the Account table.
 * Server-only — never expose this value to the client. This is the sole
 * mechanism API routes and server pages should use to obtain the token now
 * that the session callback no longer attaches it to the client session.
 */
export async function getGitHubAccessToken(userId: string): Promise<string | null> {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "github" },
    select: { access_token: true },
  });
  return account?.access_token ?? null;
}
