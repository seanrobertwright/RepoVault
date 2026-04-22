---
title: "Docker CLI OAuth Callback Networking"
aliases: [docker-oauth-localhost, oauth-port-mapping, docker-cli-login]
tags: [docker, oauth, networking, cli, authentication]
sources:
  - "daily/2026-04-12.md"
created: 2026-04-12
updated: 2026-04-12
---

# Docker CLI OAuth Callback Networking

CLI tools that implement OAuth interactive login (e.g., Codex, Gemini CLI, GitHub CLI) start ephemeral HTTP servers on `localhost` to receive the OAuth callback. When these CLIs run inside a Docker container, the callback URL points to `localhost` inside the container's network namespace, which is unreachable from the host browser that handles the OAuth authorization. The fix requires explicit port range mapping between the container and host.

## Key Points

- CLI OAuth flows spawn a temporary HTTP server on a random high port (e.g., `localhost:1455`) to receive the authorization callback
- Inside Docker, `localhost` refers to the container's loopback, not the host's — the host browser cannot reach the callback server
- Port range mapping (e.g., `-p 1024-1999:1024-1999`) in the Docker container configuration exposes the callback ports to the host
- CLIs like `codex login` use ephemeral ports with no configuration option for port selection, requiring a broad port range mapping
- The browser-based OAuth flow (authorization URL opens in host browser → redirect to callback URL) crosses the container/host network boundary

## Details

The OAuth 2.0 authorization code flow used by many CLI tools works by starting a local HTTP server to act as the redirect URI endpoint. The CLI prints or opens an authorization URL in the browser, the user authenticates with the OAuth provider (GitHub, Google, etc.), and the provider redirects back to `http://localhost:<port>/callback` with an authorization code. The CLI's local server receives this code and exchanges it for tokens.

This flow breaks in Docker because of network namespace isolation. The container has its own `localhost` (127.0.0.1) that is not the same as the host's `localhost`. When the OAuth provider redirects the host browser to `http://localhost:1455/callback`, the browser tries to connect to port 1455 on the host machine, but the callback server is listening on port 1455 inside the container. Without explicit port mapping, the connection fails with "didn't send data" or a connection refused error.

The solution is to map the relevant port range in the Docker configuration. Since CLI tools typically use ephemeral ports in the 1024+ range and do not expose a way to configure which port they use, a range must be mapped. For RepoVault's agent container, the range `1024-1999` was chosen as a practical compromise — broad enough to catch the ports CLIs actually use, narrow enough to avoid excessive resource allocation. This is configured via Docker Compose's `ports` directive or the `-p` flag on `docker run`.

## Related Concepts

- [[concepts/python-subprocess-gc-lifecycle]] - Even with correct port mapping, the OAuth callback server can be killed by garbage collection before the redirect completes
- [[concepts/cli-ephemeral-port-oauth]] - The ephemeral port allocation pattern that necessitates range mapping
- [[concepts/nextjs-16-middleware-deprecation]] - Auth redirect issue discovered in the same debugging session

## Sources

- [[daily/2026-04-12.md]] - Discovered when Codex OAuth login failed from Docker container; callback URL pointed to unreachable localhost inside container
