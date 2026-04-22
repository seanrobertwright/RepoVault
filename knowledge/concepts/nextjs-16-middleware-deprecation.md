---
title: "Next.js 16 Middleware Deprecation"
aliases: [nextjs-middleware-deprecated, middleware-ts-removed, next16-auth-redirect]
tags: [next-js, middleware, authentication, routing]
sources:
  - "daily/2026-04-12.md"
created: 2026-04-12
updated: 2026-04-12
---

# Next.js 16 Middleware Deprecation

Next.js 16 deprecated the `middleware.ts` convention that was previously used for request interception, including authentication redirects. Applications relying on middleware for auth gating must migrate to alternative patterns such as server-component-level redirects or route-level checks.

## Key Points

- `middleware.ts` at the project root no longer runs in Next.js 16 — the convention is deprecated
- Auth redirects that previously lived in middleware must move to server components or route handlers
- A common migration pattern is to check authentication state in the target page's server component and redirect unauthenticated users to `/login`
- The symptom is subtle: the app silently serves the wrong page (e.g., dashboard instead of login) with no error, because middleware simply never executes
- This affects any middleware-based pattern, not just authentication — rate limiting, locale detection, and header manipulation are also impacted

## Details

In Next.js versions prior to 16, `middleware.ts` (or `middleware.js`) placed at the project root was automatically invoked on every matching request before the route handler executed. This was the standard location for authentication checks, redirects, header manipulation, and other cross-cutting concerns. The middleware ran on the Edge Runtime and could return `NextResponse.redirect()` or `NextResponse.rewrite()` to alter request routing.

Next.js 16 deprecated this convention. The middleware file still exists on disk but is no longer automatically picked up by the framework. The failure mode is silent — no build error, no runtime warning — the middleware simply does not execute. This makes the issue particularly difficult to diagnose because the application appears to function normally except that the middleware's effects are missing.

For authentication redirects specifically, the recommended migration is to move the auth check into the server component of the protected page. For example, a dashboard page's server component can check the session and call `redirect('/login')` from `next/navigation` when no valid session exists. This approach is more explicit and co-located with the page it protects, though it requires adding the check to each protected route rather than having a single centralized middleware.

## Related Concepts

- [[concepts/authjs-github-oauth-issuer]] - Auth.js configuration issues that may surface during the same authentication debugging session
- [[concepts/docker-oauth-callback-networking]] - Authentication flow debugging that exposed the middleware deprecation as a compounding issue

## Sources

- [[daily/2026-04-12.md]] - Discovered when app opened dashboard instead of login page for unauthenticated users; middleware.ts was present but not executing in Next.js 16
