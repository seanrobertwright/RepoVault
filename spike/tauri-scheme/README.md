# Spike: axum `Router` behind a Tauri v2 custom URI scheme

Throwaway prototype for the wayfinder ticket *Prototype: axum Router behind a
Tauri custom URI scheme*. It checks the transport chosen in *Decide: how the
React UI talks to the Rust backend in each build* on Windows/WebView2. Do not
build on this code.

## What it is

- `src/main.rs`: one axum `Router` holding the test routes and the static UI.
  `register_asynchronous_uri_scheme_protocol("app", …)` converts each
  `http::Request` into an axum request, calls `Router::oneshot`, collects the
  response body, and responds. The window opens `app://localhost/`, which
  WebView2 serves as `http://app.localhost/`.
- Two commands, `ping` (`invoke`) and `stream` (`tauri::ipc::Channel<ChatEvent>`),
  declared in an app manifest in `build.rs` and granted in
  `capabilities/main.json`.
- `ui/app.js` runs every check on load and POSTs the results to `/api/report`.
  The app writes them to `$SPIKE_OUT/run-<phase>.json`.
  `results/` holds the committed results, with local paths replaced by `<SPIKE_OUT>`.

## Run it

```sh
cargo build --release
# phase 1: fresh WebView2 profile (delete %LOCALAPPDATA%\com.repovault.spike-scheme first)
SPIKE_OUT=… SPIKE_PHASE=1 SPIKE_AUTOEXIT=1 target/release/spike-tauri-scheme.exe
# phase 2: same profile, after a restart
SPIKE_OUT=… SPIKE_PHASE=2 SPIKE_AUTOEXIT=1 target/release/spike-tauri-scheme.exe
```

## Results (Windows 11, WebView2 158, Tauri 2, release build)

| # | Check | Result |
|---|-------|--------|
| 1 | `fetch` GET and POST with JSON through the scheme | **Yes.** Status (200, 201, 404, 418, 500), `statusText`, custom headers, `content-type` and body all arrive intact. The request URI arrives as `app://localhost/...` with **no `Host` header**, so host checks read `uri().host()` (`localhost`). POST includes `Origin: http://app.localhost`. |
| 2 | `invoke` and a `Channel` stream from the scheme origin | **Yes.** `invoke` returns in about 2 ms. 25 `Channel` events plus `done` arrive in order. The scheme origin counts as *local*, so no `remote` URL entry is needed. **Gotcha:** without an app manifest, app commands skip the ACL entirely. They worked even when the capability didn't cover the window. With `tauri_build::AppManifest::commands(&[…])` in `build.rs`, the capability must grant `allow-<cmd>`, and an uncovered window gets `Command ping not allowed by ACL`. |
| 3 | `HttpOnly` cookie set by a scheme response | **Yes.** It's sent on later fetches, and JavaScript can't see it (`document.cookie` is empty and `Set-Cookie` isn't exposed). After a restart, cookies with `Max-Age` persist, **including `Secure`** (`http://app.localhost` is a trustworthy origin). A cookie without `Max-Age` (browser session only) is dropped on restart, as expected. |
| 4 | Downloads | **Yes.** An `<a download>` pointing at an `attachment` response fires `on_download` `Requested` then `Finished { success: true }` for 22 B and 50 MB, and the files land where the hook sets `destination`. `fetch().arrayBuffer()` worked up to 500 MB (1 MB 9 ms, 50 MB 0.45 s, 200 MB 1.7 s, 500 MB 4 s). **Cost:** the body is buffered several times. A run that included the 500 MB fetch peaked at about 2 GB in the host process and about 3.5 GB across WebView2. Practical ceiling: keep scheme responses at or below about 50 MB. Anything larger should be a command that writes straight to disk. |
| 5 | CSP | **Yes.** `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; connect-src 'self' ipc: http://ipc.localhost`, sent as a header on the HTML response, blocks the inline test script and leaves fetch, IPC and `Channel` working. IPC also worked with `connect-src 'self'` alone. Keep the IPC origins anyway, as Tauri documents. Tauri doesn't inject the CSP into scheme responses, so the backend must send the header itself. |

The fallback (UI on the default asset origin, CORS to the scheme) wasn't needed.

## Notes for the real build

- A `Router` is cheap to clone. The spike stores it in managed state and calls
  `oneshot` per request on `tauri::async_runtime`.
- Avoid the extra copy: build the response from `Bytes` without `to_vec()`.
  For example, use `Vec::from(bytes)`, which reuses the buffer when it's unique.
- `on_navigation` is the navigation lock. `on_download` must be set or
  WebView2 shows its own download UI and save location.
- `window.__TAURI_INTERNALS__` is present without `withGlobalTauri`.
  `window.__TAURI__` stays absent.
