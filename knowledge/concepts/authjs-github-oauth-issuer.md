---
title: "Auth.js GitHub OAuth Issuer Mismatch"
aliases: [github-iss-parameter, auth-core-issuer, oauth-issuer-validation]
tags: [auth-js, github, oauth, authentication, next-auth]
sources:
  - "daily/2026-04-09.md"
created: 2026-04-09
updated: 2026-04-09
---

# Auth.js GitHub OAuth Issuer Mismatch

GitHub began sending an `iss` (issuer) parameter in OAuth callbacks with the value `https://github.com/login/oauth`. The `@auth/core` library (beta versions around v0.41.0) defaults the expected issuer to `"https://authjs.dev"` when no `issuer` is configured on the provider. This mismatch causes login to fail with the error: `unexpected "iss" (issuer) response parameter value`.

## Key Points

- GitHub now sends `iss=https://github.com/login/oauth` in OAuth callback responses — this is a relatively recent change
- `@auth/core@0.41.0` uses `provider.issuer ?? "https://authjs.dev"` as the expected issuer, causing a mismatch with GitHub's actual value
- The fix is to explicitly set `issuer: "https://github.com/login/oauth"` on the GitHub provider configuration
- The `checks` provider option in Auth.js does not control `iss` validation — that validation happens deeper in the `oauth4webapi` library
- Clearing the `.next` cache does not resolve this error since it originates in library-level issuer verification

## Details

The `iss` (issuer) parameter is part of the OAuth 2.0 Authorization Server Issuer Identification specification (RFC 9207). It allows OAuth clients to verify that an authorization response came from the expected authorization server, mitigating mix-up attacks. GitHub's adoption of this parameter is a security improvement, but it broke Auth.js configurations that relied on the library's default behavior.

In `@auth/core` beta versions, the issuer validation logic uses the provider's configured `issuer` value, falling back to `"https://authjs.dev"` — a placeholder that was never meant to match any real OAuth provider. When GitHub started including `iss` in its responses, the validation in `oauth4webapi` (the underlying OAuth library) compared `"https://github.com/login/oauth"` against `"https://authjs.dev"` and rejected the response.

The workaround is straightforward: add `issuer: "https://github.com/login/oauth"` to the GitHub provider configuration in the Auth.js setup. This should be monitored as `@auth/core` matures past beta — a proper fix may set the correct default for the GitHub provider, making the explicit override unnecessary.

A related lesson: after a database reset via `prisma migrate reset`, all user-configured data (including AI settings and other application-specific rows) is wiped. Features that depend on persisted configuration may appear broken until the user reconfigures them — this is distinct from an actual bug and should be verified before investigating further.

## Related Concepts

- [[concepts/dnd-kit-pointer-capture]] - Unrelated technically but discovered in the same project session
- [[concepts/dom-hit-testing-drag-drop]] - Unrelated technically but discovered in the same project session

## Sources

- [[daily/2026-04-09.md]] - Discovered when GitHub OAuth login broke after a database reset; the `iss` parameter mismatch was the root cause, not cache or DB state
