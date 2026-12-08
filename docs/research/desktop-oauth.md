# Research: GitHub sign-in for the desktop (Tauri) build

Answers issue #11, part of the Tauri desktop map (#9). Researched 2026-12-08
against GitHub's docs (the `github/docs` source repo), the Auth.js source
(`nextauthjs/next-auth`, `packages/core`), the Tauri v2 docs, and RFC 8252.

## Current setup in RepoVault

`src/lib/auth.ts` configures NextAuth v5 (`next-auth` 5 beta, `@auth/prisma-adapter`)
with one GitHub **OAuth App** provider, `session: { strategy: "database" }`,
`trustHost: true`, and classic OAuth scopes
(`read:user user:follow repo read:discussion read:org workflow`). The GitHub token
is stored in the Prisma `Account` row and read server-side by
`getGitHubAccessToken`. `.env.example` documents a fixed callback of
`http://localhost:6809/api/auth/callback/github` and sets `NEXTAUTH_URL` to the
same origin.

## Short answer

1. **Runtime port: yes, for an OAuth App**, if the registered callback and the
   runtime origin use the loopback literal `127.0.0.1` rather than `localhost`.
   GitHub documents a port exemption for loopback redirects on OAuth Apps. It does
   not document one for GitHub Apps.
2. **Cookies: fine only if the whole flow runs inside the WebView2 webview.** If
   GitHub sign-in opens in the system browser, as RFC 8252 requires, Auth.js's
   PKCE and state cookies and the session cookie live in the wrong cookie jar,
   so stock Auth.js cannot complete the flow without a handoff step.
3. **Client secret in the binary: GitHub says you cannot keep it secret and must
   ship it anyway for the code flow.** Treat it as public and rely on PKCE. The
   device flow needs no secret.
4. **Recommendation:** keep the web build exactly as it is. For the desktop build,
   run the GitHub authorization (system browser, loopback, PKCE) outside Auth.js's
   cookie-bound callback, then hand the result to the sidecar, which writes the
   same `User`/`Account`/`Session` rows the Prisma adapter writes and sets the
   session cookie in the webview through a one-time code. Details below.

## 1. Loopback redirect with a runtime port

### What GitHub says

OAuth Apps (`authorizing-oauth-apps.md`, section "Loopback redirect urls"):

> The optional `redirect_uri` parameter can also be used for loopback URLs, which
> is useful for native applications running on a desktop computer. If the
> application specifies a loopback URL and a port, then after authorizing the
> application users will be redirected to the provided URL and port. The
> `redirect_uri` does not need to match the port specified in the callback URL for
> the app.
>
> For the `http://127.0.0.1/path` callback URL, you can use this `redirect_uri` if
> your application is listening on port `1234`: `http://127.0.0.1:1234/path`
>
> Note that OAuth RFC recommends not to use `localhost`, but instead to use
> loopback literal `127.0.0.1` or IPv6 `::1`.

Source: <https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#loopback-redirect-urls>

GitHub Apps (`about-the-user-authorization-callback-url.md`): "You can specify up
to 10 callback URLs." With wildcard matching disabled "the redirect URL must
exactly match the callback URL"; with it enabled "the redirect URL's host
(excluding subdomains) and port must exactly match the callback URL." The page
says nothing about loopback addresses.
Source: <https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-user-authorization-callback-url>

RFC 8252 section 7.3: "The authorization server MUST allow any port to be
specified at the time of the request for loopback IP redirect URIs." Section 8.3
recommends the IP literal over `localhost`.
Source: <https://datatracker.ietf.org/doc/html/rfc8252#section-7.3>

**Conclusion.** An OAuth App with callback `http://127.0.0.1/api/auth/callback/github`
accepts `redirect_uri=http://127.0.0.1:<any port>/api/auth/callback/github`. The
GitHub App docs promise only exact host-and-port matching, so with a GitHub App
plan on either a fixed port or one of up to 10 registered ports, unless a live
test shows the loopback exemption also applies. This was not tested here.

### What Auth.js sends as `redirect_uri`

In `packages/core/src/lib/utils/env.ts` `createActionURL`, the base URL is
`AUTH_URL ?? NEXTAUTH_URL` when set; otherwise it is built from the
`x-forwarded-host`/`host` header and protocol (headers are honoured when
`trustHost` is true, which RepoVault sets). `providers.ts` then sets the
provider's `callbackUrl` to `${url}/callback/${id}`.

Consequences for the sidecar:

- Do **not** ship the `.env.example` value `NEXTAUTH_URL=http://localhost:6809`
  in the desktop build. Either set `AUTH_URL=http://127.0.0.1:<port>/api/auth`
  when the Tauri shell spawns the sidecar, or leave it unset and make the
  webview load `http://127.0.0.1:<port>` so the `Host` header is correct.
- Load the app via `127.0.0.1`, not `localhost`. Cookies are per host, and the
  redirect must hit the same host the cookies were set on.
- Auth.js already uses PKCE for GitHub: `providers.ts` defaults
  `checks` to `["pkce"]`, and the provider is configured with the client
  secret, which GitHub requires at token exchange.

## 2. Cookies and the session in WebView2

Facts from source and docs:

- Auth.js cookie defaults (`packages/core/src/lib/utils/cookie.ts`
  `defaultCookies`): `sameSite: "lax"`, `httpOnly`, and the `__Secure-`/`__Host-`
  prefixes plus `secure` only when the site URL is `https`. On
  `http://127.0.0.1:<port>` the cookies are plain, non-secure, first-party
  cookies; WebView2 stores them like any Chromium profile would.
- The PKCE verifier and state are kept in short-lived sealed cookies
  (`checks.ts`, 15-minute TTL). At the callback, a missing cookie throws
  `InvalidCheck("pkce cookie was missing")` (`checks.ts`).
- Tauri windows can load an external URL ("Must use either the `http` or `https`
  schemes"). The app's own assets otherwise come from `http://<scheme>.localhost`
  on Windows (`https://` if `useHttpsScheme` is set). Point the window at the
  sidecar origin so the UI and `/api/auth/*` are same-origin.
  Source: <https://v2.tauri.app/reference/config/>
- WebView2 data (cookies, localStorage) persists in the webview data directory
  unless `incognito` is set; `dataDirectory` can relocate it (same page).
  Sessions therefore survive restarts, and the session row lives in the
  local Prisma database.

**Flow A: everything inside the webview.** The user clicks "Sign in with GitHub",
the webview navigates to github.com, then back to
`http://127.0.0.1:<port>/api/auth/callback/github`. All cookies are in one jar,
so stock Auth.js works unchanged. The catch: RFC 8252 section 8.12 says "native
apps MUST NOT use embedded user-agents to perform authorization requests". The
app can observe the GitHub login page, and the user loses their browser's
existing GitHub session and password manager. Acceptable for a dev build; not
the recommended production path.

**Flow B: system browser.** If the shell opens github.com in the default browser,
the callback lands in the browser. The browser has no PKCE/state cookie (they
were set in WebView2), so Auth.js throws `InvalidCheck`. Even if it succeeded,
the session cookie would be set in the browser, not the webview. A handoff step
is required; see the recommendation.

## 3. Alternatives compared

| Option | Needs client secret | Redirect | Fits current Auth.js setup | Notes |
| --- | --- | --- | --- | --- |
| OAuth App, loopback + PKCE (system browser) | Yes at token exchange (cannot be kept secret) | `127.0.0.1`, any port | Needs a handoff, not the stock callback | Same scopes as the web build. GitHub's preferred pattern for public clients. |
| OAuth App, embedded webview | Yes | `127.0.0.1`, any port | Works unchanged | Violates RFC 8252 section 8.12. |
| Device flow | No | None | Needs a handoff | Must be enabled in app settings. GitHub's best-practice pages warn it enables phishing and should be enabled only in constrained environments, while the GitHub App token page lists desktop apps as a device-flow use case. |
| Deep link (custom scheme) | Yes | `com.example.repovault:/...` | Needs a handoff | Tauri `deep-link` plugin. On Windows the link arrives as a CLI arg to a **new process** unless `tauri-plugin-single-instance` with its `deep-link` feature is used; registration happens on install (or at runtime in dev). Whether GitHub accepts non-HTTP callbacks is disputed between sources (see open questions). |
| GitHub App user token + PKCE | Yes at token exchange | Exact match, up to 10 URLs | New provider config | Fine-grained permissions instead of scopes; token reaches only repos where the app is installed and the user has access; user tokens expire (8 h) with a 6-month refresh token. Requires re-mapping the current scope list and installing the app on each org. |
| Personal access token | n/a | None | Needs a non-OAuth sign-in path | No identity flow at all; user pastes a token. Auth.js Credentials provider is designed for JWT sessions (`assert.ts` rejects credentials-only with `strategy: "database"`). Simple fallback, poor UX. |

Sources for the table:

- Device flow, secret not needed, enabling it, polling `interval` and
  `slow_down`: <https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow>
- Device-flow caution and PKCE preference ("It is preferable to use the
  authorization code with PKCE over the device flow"; "do not enable the device
  flow for your application unless you are using the app in a constrained
  environment"): <https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/best-practices-for-creating-an-oauth-app>
  and <https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/best-practices-for-creating-a-github-app>
- GitHub App user tokens: PKCE `S256` only, client secret required at exchange,
  `expires_in` 28800, `refresh_token_expires_in` 15897600, "CLI tools, simple
  Raspberry Pis, and desktop applications should use the device flow":
  <https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app>
- GitHub App user-token access limits ("The app can only access resources in an
  account where it is installed"): <https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-with-a-github-app-on-behalf-of-a-user>
- "In general, GitHub Apps are preferred over OAuth apps":
  <https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/differences-between-github-apps-and-oauth-apps>
- Tauri deep links: <https://v2.tauri.app/plugin/deep-linking/>
- Loopback helper plugin for Tauri v2 (community): <https://github.com/FabianLars/tauri-plugin-oauth>

## 4. Shipping a client secret in the binary

GitHub, both best-practice pages, section on client secrets:

> If your app is a public client (a native app that runs on the user's device,
> CLI utility, or single-page web application), you cannot secure your client
> secret. [...] You do have to ship the client secret in the application's code
> [...] you should use PKCE to better secure the authentication flow.

The GitHub App page adds that "public clients are trivially spoofable - anyone
can reuse your app's client ID to sign in."

RFC 8252 section 8.5: "Secrets that are statically included as part of an app
distributed to multiple users should not be treated as confidential secrets."

So it is *accepted* by GitHub, but only as a public value. It must not be the
same OAuth App (or secret) the hosted web build uses: a leaked desktop secret
would then let anyone exchange codes for the web app. Register a separate
desktop OAuth App. Note too that GitHub OAuth Apps can now opt in to expiring
tokens (8 h access, 6-month refresh), and refresh needs the client secret
"unless the token was generated using the device flow". RepoVault stores only
`access_token` today and has no refresh logic, so do not enable expiring tokens
on the desktop app until refresh is implemented.

A self-hosted variant also exists: each user registers their own OAuth App and
enters the ID and secret on first run, which is how `.env.example` works today.
Nothing is shipped, at the cost of setup friction.

## 5. Recommendation

Keep `src/lib/auth.ts` and the web OAuth App exactly as they are. For desktop:

1. **Register a separate OAuth App** for desktop with callback
   `http://127.0.0.1/desktop/callback` (any path; the port floats). Treat its
   secret as public.
2. **Tauri shell picks a free port**, spawns the sidecar with that port, and
   loads the window at `http://127.0.0.1:<port>` (not `localhost`). Set
   `AUTH_URL` to match, or leave it unset and rely on `trustHost`.
3. **Sign-in runs in the system browser**, driven by a desktop-only route in the
   sidecar (or by Rust via `tauri-plugin-oauth`): generate PKCE verifier and
   state server-side and keep them in memory, open
   `github.com/login/oauth/authorize?redirect_uri=http://127.0.0.1:<port>/desktop/callback&code_challenge=...`
   with the shell `open` API, and handle the callback route by exchanging the code
   (client ID, secret, verifier).
4. **Hand off to Auth.js's tables, not its callback.** The desktop callback
   applies the same allowlist as `isSignInAllowed`, upserts `User` and `Account`
   exactly as the Prisma adapter would (`provider: "github"`,
   `providerAccountId`, `access_token`, `scope`, plus `githubId`), and creates a
   `Session` row through the adapter's `createSession`. It then stores a
   single-use, short-lived handoff code, shows "you can close this tab", and
   signals the webview, which navigates to
   `/desktop/session?code=...`. That route consumes the code and sets the
   Auth.js session cookie (`authjs.session-token`, httpOnly, `sameSite=lax`) in
   the WebView2 jar. From then on `auth()`, `requireAuth`, and
   `getGitHubAccessToken` work unchanged.
5. **Gate the desktop routes** on a build flag or env var that the web build
   never sets, and bind the sidecar to `127.0.0.1` only.
6. **Development shortcut:** Flow A (in-webview sign-in against the desktop
   OAuth App with a `127.0.0.1` callback) works with no code changes and is fine
   until step 4 exists.

Device flow is the fallback if the loopback route proves unreliable (firewall
prompts, port binding). It removes the secret but GitHub's own best-practice
pages discourage it for apps that can open a browser. A GitHub App migration is
worth its own decision: it changes the permission model and the token lifetime
for the web build too, so it does not meet the "web auth unchanged" constraint.

## Open questions

- **GitHub App loopback port.** The OAuth App docs exempt the port; the GitHub
  App docs only describe exact matching. Test before relying on a floating port
  with a GitHub App.
- **Custom-scheme callbacks on GitHub.** `tauri-plugin-oauth`'s README says
  GitHub does not allow custom URI schemes as redirect URLs, while GitHub's own
  `authorizing-oauth-apps` page mentions apps with "a non-HTTP redirect URI"
  (under the `prompt` parameter). Not verified by test; the recommendation
  avoids depending on it.
- **WebView2 and passkeys/WebAuthn** for Flow A were not researched.
