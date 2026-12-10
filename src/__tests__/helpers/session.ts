import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE = "authjs.session-token";

/** Stores an Auth.js session for the user and returns the cookie that sends it. */
export async function storeSession(
  userId: string,
  expires = new Date(Date.now() + 60_000),
): Promise<string> {
  const { sessionToken } = await prisma.session.create({
    data: { sessionToken: crypto.randomUUID(), userId, expires },
  });
  return `${SESSION_COOKIE}=${sessionToken}`;
}

/**
 * Creates a signed-in user. `token` is what GitHub gave them, if anything.
 * Returns their ID, for cleanupUser(), and the headers their browser sends.
 */
export async function signIn(token: string | null) {
  const { id: userId } = await prisma.user.create({ data: { name: "Signed-in user" } });
  if (token) {
    await prisma.account.create({
      data: {
        userId,
        type: "oauth",
        provider: "github",
        providerAccountId: userId,
        access_token: token,
      },
    });
  }
  const headers = new Headers({
    host: "localhost:6809",
    "x-forwarded-proto": "http",
    cookie: await storeSession(userId),
  });
  return { userId, headers };
}
