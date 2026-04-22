---
title: "Python Subprocess Garbage Collection and Process Lifecycle"
aliases: [subprocess-gc, process-keepalive, python-child-process-gc]
tags: [python, subprocess, garbage-collection, process-management]
sources:
  - "daily/2026-04-12.md"
created: 2026-04-12
updated: 2026-04-12
---

# Python Subprocess Garbage Collection and Process Lifecycle

In Python, `subprocess.Popen` objects that go out of scope can be garbage collected, which may terminate the child process. When a subprocess is spawned to run an OAuth callback server and the parent code does not retain a reference to the `Popen` object, the garbage collector can finalize it — killing the callback server before the OAuth redirect completes. The fix is to explicitly hold references to subprocess objects for their required lifetime.

## Key Points

- Python's garbage collector can collect `subprocess.Popen` objects when they go out of scope, potentially terminating the child process
- OAuth callback servers spawned as subprocesses are particularly vulnerable because they must stay alive for the duration of the browser-based OAuth flow (potentially 30+ seconds)
- A `_keep_login_alive()` pattern that holds the process reference for a fixed duration (e.g., 120 seconds) prevents premature GC
- This pattern must be applied consistently across all CLI login handlers (Codex, Gemini, GitHub) that spawn subprocess-based callback servers
- The symptom is intermittent: the callback server dies between URL extraction and OAuth redirect completion, producing "didn't send data" errors

## Details

When Python spawns a child process via `subprocess.Popen`, the returned `Popen` object holds a reference to the child process. If this object is assigned to a local variable in a function that returns before the child process finishes its work, the `Popen` object becomes eligible for garbage collection. Python's `Popen.__del__` method (the finalizer) may close file descriptors and, depending on the platform and Python version, can lead to the child process being terminated or orphaned in an undesirable state.

In the context of CLI OAuth login flows, the pattern is: spawn a subprocess that starts an HTTP callback server, extract the authorization URL from its stdout, open the URL in the browser, and wait for the OAuth provider to redirect back. If the function that spawned the subprocess returns after extracting the URL (because the URL is all it immediately needs), the `Popen` object may be collected before the OAuth redirect arrives at the callback server. The server dies, and the browser receives a "didn't send data" error.

The solution is a keepalive pattern: after spawning the subprocess and extracting the URL, explicitly hold the `Popen` reference for a sufficient duration. In RepoVault, a `_keep_login_alive()` function retains the process reference for 120 seconds, which is more than enough time for a user to complete the OAuth flow in their browser. This pattern was applied uniformly across Codex, Gemini, and GitHub CLI login handlers to ensure consistent behavior.

## Related Concepts

- [[concepts/docker-oauth-callback-networking]] - Docker networking issues that compound with subprocess lifecycle problems during CLI OAuth
- [[concepts/cli-ephemeral-port-oauth]] - The ephemeral callback server pattern where subprocess lifecycle management is critical

## Sources

- [[daily/2026-04-12.md]] - Discovered when OAuth login processes were being garbage collected after URL extraction, killing callback servers before the OAuth redirect completed
