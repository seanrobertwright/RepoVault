import { createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";
import type { Client } from "@libsql/client";
import { MASTER_KEY } from "./rust-backend";

/** The cookie that carries a session, on both backends. */
export const SESSION_COOKIE = "repovault_session";
/** The cookie that keeps a sign-in's state while the user is at GitHub. */
export const STATE_COOKIE = "repovault_sign_in";

const DAY = 24 * 60 * 60 * 1000;

/** Text as the Rust server stores a session's token: its SHA-256, in hexadecimal. */
export const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Signs a seeded user in and returns the request headers that prove it.
 *
 * This is the only place that knows how sessions are stored: a row in `auth_session`
 * with the hash of the cookie's value, as the Rust server writes it after GitHub
 * sign-in. Both backends read it.
 */
export async function signIn(client: Client, userId: string): Promise<Record<string, string>> {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const stamp = (time: number) => new Date(time).toISOString().replace("Z", "+00:00");
  await client.execute({
    sql: "INSERT INTO auth_session (token_hash, user_id, expires_at, last_seen_at) VALUES (?, ?, ?, ?)",
    args: [hashOf(token), userId, stamp(now + 30 * DAY), stamp(now)],
  });
  return { cookie: `${SESSION_COOKIE}=${token}` };
}

/** What the state cookie holds. `expires` is in seconds since 1970. */
export interface SignInState {
  state: string;
  verifier: string;
  returnTo: string;
  expires: number;
}

/**
 * The state cookie that the server would have set for this state, signed with the key
 * it derives from the master key the suite gives it. Cases use it to reach the callback
 * without a browser, including with a state that has expired.
 */
export function stateCookie(state: SignInState): string {
  const key = Buffer.from(
    hkdfSync("sha256", Buffer.from(MASTER_KEY, "hex"), Buffer.alloc(0), "repovault/cookie-signing", 32),
  );
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  const signature = createHmac("sha256", key).update(payload).digest("base64url");
  return `${STATE_COOKIE}=${payload}.${signature}`;
}
