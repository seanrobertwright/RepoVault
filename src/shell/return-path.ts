/**
 * The page to open after sign-in, taken from the address bar, where anyone can
 * write it. Returns undefined unless it is another page of this app.
 */
export function returnPath(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.startsWith("/")) return undefined;
  let url: URL;
  try {
    url = new URL(value, window.location.origin);
  } catch {
    return undefined;
  }
  // "//host" names another site, even when it only appears once "/.//host" is resolved.
  if (url.origin !== window.location.origin || url.pathname.startsWith("//")) return undefined;
  if (url.pathname === "/login") return undefined;
  return url.pathname + url.search + url.hash;
}
