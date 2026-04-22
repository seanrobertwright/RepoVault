---
title: "Connection: Docker Networking and Subprocess GC in CLI OAuth"
connects:
  - "concepts/docker-oauth-callback-networking"
  - "concepts/python-subprocess-gc-lifecycle"
  - "concepts/cli-ephemeral-port-oauth"
sources:
  - "daily/2026-04-12.md"
created: 2026-04-12
updated: 2026-04-12
---

# Connection: Docker Networking and Subprocess GC in CLI OAuth

## The Connection

Three independent constraints — Docker network namespace isolation, Python subprocess garbage collection, and CLI ephemeral port allocation — combine to create a multi-layered failure mode for interactive OAuth login in containerized environments. Fixing any single layer in isolation still leaves the OAuth flow broken; all three must be addressed together.

## Key Insight

The debugging path is deceptive because each fix appears to solve the problem but reveals the next layer. First, Docker port mapping is added to make the callback server reachable from the host browser — but login still fails because the subprocess is garbage collected before the redirect arrives. After adding process keepalive, the flow works but only for the specific port that happened to be mapped — if the CLI picks a different ephemeral port on the next attempt, it breaks again. The full solution requires: (1) broad port range mapping for ephemeral port coverage, (2) subprocess reference retention for process lifecycle, and (3) understanding that these are independent failure modes that happen to manifest with the same symptom ("didn't send data").

## Evidence

In RepoVault's Docker-based agent container, Codex OAuth login failed with "didn't send data" errors. The first diagnosis was correct (Docker networking: callback server on localhost inside container is unreachable from host browser), and port mapping was added. But login still failed with the same error. The second diagnosis revealed that the Python subprocess running the callback server was being garbage collected after the authorization URL was extracted, killing the server before the OAuth redirect arrived. A `_keep_login_alive()` function was added to retain process references for 120 seconds. Both fixes were necessary; neither alone was sufficient.

## Related Concepts

- [[concepts/docker-oauth-callback-networking]]
- [[concepts/python-subprocess-gc-lifecycle]]
- [[concepts/cli-ephemeral-port-oauth]]
- [[concepts/nextjs-16-middleware-deprecation]] — Discovered in the same session; the middleware deprecation caused the initial auth failure that led to investigating the CLI login path
