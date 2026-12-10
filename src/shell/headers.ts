import { headers, policy } from "./security-headers.json";

/**
 * The headers the web build is served with. The Rust server makes them from the same
 * file, and adds the desktop app's sources there (`crates/server/src/security.rs`).
 * `changes` replaces whole rules of the Content Security Policy.
 */
export function securityHeaders(changes: Partial<typeof policy> = {}) {
  const rules = Object.entries({ ...policy, ...changes });
  return {
    ...headers,
    "content-security-policy": rules
      .map(([rule, sources]) => [rule, ...sources].join(" "))
      .join("; "),
  };
}
