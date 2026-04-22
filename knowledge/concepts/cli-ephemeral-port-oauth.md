---
title: "CLI Ephemeral Port OAuth Callbacks"
aliases: [ephemeral-port-oauth, cli-oauth-callback-port, oauth-localhost-callback]
tags: [cli, oauth, networking, authentication]
sources:
  - "daily/2026-04-12.md"
created: 2026-04-12
updated: 2026-04-12
---

# CLI Ephemeral Port OAuth Callbacks

Many CLI tools (Codex, Gemini CLI, GitHub CLI) implement OAuth 2.0 interactive login by spawning a temporary HTTP server on an ephemeral high port (e.g., `localhost:1455`) to receive the authorization callback. These CLIs typically do not expose configuration options for selecting the callback port, making it impossible to predict or control which port will be used for a given login attempt.

## Key Points

- CLIs like `codex login` bind to OS-assigned ephemeral ports (typically in the 1024-65535 range) for OAuth callback servers
- There is generally no CLI flag or environment variable to control which port the callback server uses
- The callback URL (e.g., `http://localhost:1455/callback`) is dynamically constructed and passed to the OAuth provider as the `redirect_uri`
- This design works seamlessly in native environments but creates challenges in containerized environments where specific ports must be pre-mapped
- OAuth providers that enforce strict redirect URI matching require the exact port to be pre-registered, though most CLIs use `localhost` URIs which are often exempt from this restriction

## Details

The OAuth 2.0 authorization code flow requires a redirect URI where the authorization server sends the user after authentication. For CLI tools, this is typically a `localhost` HTTP endpoint. The standard pattern is: the CLI opens an available port (using the OS's ephemeral port allocation by binding to port 0), starts an HTTP server on that port, constructs the authorization URL with the dynamically chosen port in the `redirect_uri` parameter, and waits for the callback.

This ephemeral port pattern is a pragmatic choice for CLI developers. It avoids port conflicts (no hardcoded port that might already be in use), requires no configuration from the user, and works transparently in native environments. The `localhost` redirect URI is given special treatment by most OAuth providers — Google, GitHub, and others allow any port on `localhost` without pre-registration, specifically to support this CLI pattern (per RFC 8252, Section 7.3).

The challenge emerges in Docker or other containerized environments where port mapping must be declared at container startup. Since the CLI chooses its port at runtime and provides no way to influence the choice, the container must map a range of ports to ensure the dynamically chosen port is accessible from the host. In practice, CLI tools tend to select ports in the low-ephemeral range (1024-2000), which narrows the range that needs to be mapped, but this is an observed behavior rather than a guaranteed contract.

## Related Concepts

- [[concepts/docker-oauth-callback-networking]] - The Docker networking problem created by ephemeral port allocation
- [[concepts/python-subprocess-gc-lifecycle]] - Process lifecycle management for the callback servers spawned on these ephemeral ports

## Sources

- [[daily/2026-04-12.md]] - Observed that `codex login` used port 1455 for its OAuth callback with no option to configure port selection
