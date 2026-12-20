import { createHash } from "node:crypto";
import { createE2EClient } from "./client";

export const TEST_SESSION_TOKEN = "e2e-test-session-token";
export const TEST_USER_EMAIL = "e2e@test.local";
const TEST_USER_ID = "e2e-test-user";
const GITHUB_ID = "12345";
const TOKEN_HASH = createHash("sha256").update(TEST_SESSION_TOKEN).digest("hex");

/** Signs the test user in: the user, their GitHub account and a session, as the server stores them. */
export async function seedTestUser() {
  const db = createE2EClient();
  try {
    await db.batch(
      [
        {
          sql: `INSERT INTO "User" (id, email, name, githubId) VALUES (?, ?, 'E2E Test User', ?)
                ON CONFLICT (id) DO NOTHING`,
          args: [TEST_USER_ID, TEST_USER_EMAIL, GITHUB_ID],
        },
        {
          sql: `INSERT INTO Account (id, userId, type, provider, providerAccountId, access_token)
                VALUES ('e2e-test-account', ?, 'oauth', 'github', ?, 'gho_fake_e2e_token')
                ON CONFLICT (provider, providerAccountId) DO NOTHING`,
          args: [TEST_USER_ID, GITHUB_ID],
        },
        // Only the hash of the cookie's value is stored.
        {
          sql: `INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at)
                VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now', '+1 day'),
                        strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now'))
                ON CONFLICT (token_hash) DO UPDATE SET expires_at = excluded.expires_at`,
          args: [TOKEN_HASH, TEST_USER_ID],
        },
      ],
      "write",
    );
  } finally {
    db.close();
  }
}
