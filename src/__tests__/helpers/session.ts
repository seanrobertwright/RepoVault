import { createHash, randomBytes } from "node:crypto";
import { SESSION_COOKIE } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export { SESSION_COOKIE };

/**
 * Stores a session for the user the way the Rust backend does, with only the hash of
 * its token, and returns the cookie that sends it.
 */
export async function storeSession(
  userId: string,
  expires = new Date(Date.now() + 60_000),
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  // The form the Rust backend writes. A test may pass a time in the past.
  const stored = expires.toISOString().replace("Z", "+00:00");
  await prisma.$executeRaw`
    INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at)
    VALUES (${hash}, ${userId}, ${stored}, ${stored})`;
  return `${SESSION_COOKIE}=${token}`;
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
