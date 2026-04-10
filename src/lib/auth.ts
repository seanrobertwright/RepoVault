import { NextResponse } from "next/server";
import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";

export const { handlers, auth, signIn, signOut } = NextAuth({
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
    async signIn({ user, account }) {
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
      // Attach the user id to the session
      session.user.id = user.id;

      // Retrieve the GitHub access token from the Account table
      const account = await prisma.account.findFirst({
        where: {
          userId: user.id,
          provider: "github",
        },
        select: {
          access_token: true,
        },
      });

      if (account?.access_token) {
        (session as SessionWithToken).accessToken = account.access_token;
      }

      return session;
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
 * Require authentication for API routes. Returns the session with access token,
 * or throws a Response with 401 status if not authenticated.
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
  if (!session?.user?.id || !session?.accessToken) {
    throw NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return session;
}
