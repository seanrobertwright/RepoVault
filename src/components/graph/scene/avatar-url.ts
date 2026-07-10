/**
 * Pixi-free avatar URL construction + host allowlist (GRAPH-09).
 *
 * This is the SSRF / tracking-pixel guard (threat model T-24-04-01): the avatar
 * URL is hard-constructed from `Commit.authorLogin` (URL-encoded) and MUST pass
 * `isAllowedAvatarUrl` before `avatars.ts` hands it to `Assets.load`. No
 * user-supplied URL is ever fetched, so there is no SSRF pivot and no arbitrary
 * exfil host. The reject cases are unit-tested in `avatar-url.test.ts`.
 *
 * No Pixi import belongs here so the security tests stay jsdom-safe (RESEARCH
 * Pitfall 5).
 */

/** The ONLY host avatar images may be loaded from (GRAPH-09, RESEARCH A2). */
export const AVATAR_HOST = "avatars.githubusercontent.com";

/**
 * Build the avatar URL for a GitHub login: `https://{AVATAR_HOST}/{login}?s=32`.
 * The login is `encodeURIComponent`-encoded so a crafted login (e.g. `@evil.com`
 * or `../../evil.com`) cannot break out of the path and re-target the host — the
 * result always resolves to `AVATAR_HOST`.
 */
export function avatarUrlFor(login: string): string {
  return `https://${AVATAR_HOST}/${encodeURIComponent(login)}?s=32`;
}

/**
 * True ONLY when `url` is an `https:` URL whose hostname STRICTLY equals
 * `AVATAR_HOST`. A strict equality check (not suffix/substring) rejects spoofs
 * like `avatars.githubusercontent.com.evil.com` and `notavatars.githubusercontent.com`.
 * Parsing runs inside try/catch so malformed input returns `false`, never throws.
 */
export function isAllowedAvatarUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === AVATAR_HOST;
  } catch {
    return false;
  }
}

/**
 * Derive up to two uppercase initials from an author display name for the
 * no-login / failed-image fallback (GRAPH-09). Returns a safe `"?"` placeholder
 * for empty / whitespace-only / non-string input and never throws.
 */
export function initialsFor(name: string): string {
  if (typeof name !== "string") return "?";
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const initials = words
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return initials || "?";
}
