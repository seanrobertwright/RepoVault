import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Signs a seeded user in and returns the request headers that prove it.
 *
 * This is the only place that knows how sessions are stored. Replace its body when
 * sign-in moves to the new session table; no case or golden file changes with it.
 * Today it adds the row that Auth.js looks up by the value of its cookie.
 */
export async function signIn(client: Client, userId: string): Promise<Record<string, string>> {
  const token = randomUUID();
  const expires = new Date(Date.now() + 30 * DAY).toISOString().replace("Z", "+00:00");
  await client.execute({
    sql: "INSERT INTO Session (id, sessionToken, userId, expires) VALUES (?, ?, ?, ?)",
    args: [`session-${userId}`, token, userId, expires],
  });
  return { cookie: `authjs.session-token=${token}` };
}
