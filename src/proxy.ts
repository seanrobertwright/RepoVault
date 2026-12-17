import { type NextRequest, NextResponse } from "next/server";

/** Where GitHub sends the user back to after signing in. */
const CALLBACK_PATH = "/api/auth/callback/github";

/** The Vite development server, which `npm run dev` opens. */
const DEV_ORIGIN = "http://localhost:6809";

/** The methods that never change anything. */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The origin of RepoVault's pages: the address people open in their browser, as the Rust
 * server reads it. In development that is the Vite server, which passes the browser's
 * `Origin` through to Next.js.
 */
function ownOrigin(): string {
  // An empty one counts as unset, because `.env.example` sets them empty.
  const name = ["REPOVAULT_PUBLIC_URL", "NEXTAUTH_URL"].find((variable) => process.env[variable]?.trim());
  const value = name ? (process.env[name] ?? "").trim() : DEV_ORIGIN;
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !["http:", "https:"].includes(url.protocol) || url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`${name ?? "REPOVAULT_PUBLIC_URL"} is ${JSON.stringify(value)}, but it must be an http or https address without a path.`);
  }
  return url.origin;
}

const ORIGIN = ownOrigin();

/**
 * Refuses requests that another site's page may have made a browser send, with the same
 * rules as the Rust backend's `refuse_forgery` (`crates/server/src/security.rs`), for the
 * handlers still in Next.js. A request that can change something needs the `Origin` of
 * RepoVault's own pages, and the API refuses cross-site requests. GitHub's sign-in
 * callback is a cross-site link, and it carries its own check.
 */
export function proxy(request: NextRequest) {
  const { method, headers, nextUrl } = request;
  const fromElsewhere = !SAFE_METHODS.has(method) && headers.get("origin") !== ORIGIN;
  const path = nextUrl.pathname;
  const crossSite =
    path.startsWith("/api/") && path !== CALLBACK_PATH && headers.get("sec-fetch-site") === "cross-site";
  if (fromElsewhere || crossSite) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.next();
}
