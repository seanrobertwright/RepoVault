import { headers, policy } from "./security-headers.json";

/**
 * The headers the web build is served with. The Rust server makes them from the same
 * file, and adds the desktop app's sources there (`crates/server/src/security.rs`).
 */
export function securityHeaders() {
  const rules = Object.entries(policy);
  return {
    ...headers,
    "content-security-policy": rules
      .map(([rule, sources]) => [rule, ...sources].join(" "))
      .join("; "),
  };
}
