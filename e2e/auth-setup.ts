import { createHash } from "node:crypto";
import { createE2EClient } from "./client";

const prisma = createE2EClient();

export const TEST_SESSION_TOKEN = "e2e-test-session-token";
export const TEST_USER_EMAIL = "e2e@test.local";
const TOKEN_HASH = createHash("sha256").update(TEST_SESSION_TOKEN).digest("hex");

export async function seedTestUser() {
  const user = await prisma.user.upsert({
    where: { email: TEST_USER_EMAIL },
    update: {},
    create: {
      id: "e2e-test-user",
      email: TEST_USER_EMAIL,
      name: "E2E Test User",
      githubId: "e2e-test-12345",
    },
  });

  // A session as the Rust backend stores it: only the hash of the cookie's value.
  // The table isn't in the Prisma schema. The Rust server's migrations make it.
  await prisma.$executeRaw`
    INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at)
    VALUES (${TOKEN_HASH}, ${user.id}, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+1 day'),
            strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    ON CONFLICT (token_hash) DO UPDATE SET expires_at = excluded.expires_at`;

  await prisma.account.upsert({
    where: {
      provider_providerAccountId: {
        provider: "github",
        providerAccountId: "e2e-test-12345",
      },
    },
    update: {},
    create: {
      userId: user.id,
      type: "oauth",
      provider: "github",
      providerAccountId: "e2e-test-12345",
      access_token: "gho_fake_e2e_token",
    },
  });

  return user;
}

export async function cleanupTestUser() {
  await prisma.$executeRaw`DELETE FROM auth_session WHERE token_hash = ${TOKEN_HASH}`;
  await prisma.account.deleteMany({
    where: { providerAccountId: "e2e-test-12345" },
  });
  await prisma.user.deleteMany({
    where: { email: TEST_USER_EMAIL },
  });
}
