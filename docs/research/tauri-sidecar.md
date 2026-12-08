# Running the Next.js 16 standalone server as a Tauri v2 sidecar on Windows

Research for issue #10 (part of the Tauri desktop map, #9). Sources were read on
2026-12-08. Each claim cites the page or source file that owns it. Claims marked
**inference** follow from the cited sources but were not run against RepoVault.
Claims marked **unverified** come from secondary reports only.

## Short answer

Ship a stock `node.exe` as the Tauri sidecar and the `.next/standalone` tree as
a
Tauri resource. Start it on `127.0.0.1` with a port that Rust picks, wait on an
HTTP health route, then point the window at it. Put the sidecar in a Windows job
object that kills on close, and make the Node side exit when its stdin closes.
Bun `--compile` and Node SEA do not remove the need for files on disk for this
app, and each adds risk to the one native dependency that matters (libsql).

## What RepoVault brings to the problem

Facts from the repo at commit `40d8f15`:

- `next.config.ts` sets `output: "standalone"` and lists the OpenTelemetry,
  Langfuse and OpenInference packages in `serverExternalPackages`.
- `src/lib/prisma.ts` builds the client with `PrismaLibSql` from
  `@prisma/adapter-libsql` over `@libsql/client` against a local SQLite file,
  and
  sets WAL mode. `prisma/schema.prisma` still uses the `prisma-client-js`
  generator.
- The lockfile carries one Windows libsql binding, `@libsql/win32-x64-msvc`.
- `instrumentation.ts` `register` runs job-recovery sweeps and starts the
  OpenTelemetry `NodeSDK` on every boot, which adds to startup time.
- Server code shells out with `execFile` to `claude`
  (`src/lib/ai/providers/claude-cli.ts`), `gh`
  (`src/lib/ai/providers/github-copilot.ts`) and `git`
  (`src/lib/security/clone.ts`).
- SSE streaming lives in
  `src/app/api/chat/[sessionId]/messages/stream/route.ts`.
- `src/lib/auth.ts` sets `trustHost: true`. `.env.example` sets a fixed
  `NEXTAUTH_URL` on port 6809.
- There is no health-check route under `src/app/api`.

## How the runtime ships

### What the standalone server needs at run time

`next build` with `output: "standalone"` writes `.next/standalone` with a
minimal
`server.js` and the traced `node_modules`. It does not copy `public` or
`.next/static`; you copy those in yourself
([Next.js `output`
docs](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)).
On Windows, if standalone generation falls back to a junction point because it
cannot make a directory symlink, the output holds an absolute target and is not
relocatable (same page). Build in Developer Mode or check the output for
junctions before packaging.

The generated `server.js` (source: `packages/next/src/build/utils.ts`,
`writeStandaloneServer` template, tag `v16.1.6`) does three things that matter
here:

- `require('next')` and `require('next/dist/server/lib/start-server')` load from
  the
  traced `node_modules` on disk, and Next then loads route chunks from
  `.next/server` at run time. The server is a file tree, not one script.
- `const currentPort = parseInt(process.env.PORT, 10) || 3000`. `PORT=0` is
  falsy after parsing, so it becomes 3000. You cannot ask the OS for an
  ephemeral port through `PORT`.
- `const hostname = process.env.HOSTNAME || '0.0.0.0'`. By default it listens on
  every interface, which exposes the app to the LAN.

Next lists `@libsql/client`, `libsql`, `@prisma/client` and `prisma` as default
server-external packages
(`packages/next/src/lib/server-external-packages.jsonc`,
`v16.1.6`). They are traced into `standalone/node_modules` as real packages,
with
their `.node` binary, rather than bundled.

### Option A: bundled `node.exe` (recommended)

- Tauri sidecars are any executable listed in `bundle.externalBin`, renamed with
  the target-triple suffix (`node-x86_64-pc-windows-msvc.exe`)
  ([Tauri sidecar docs](https://v2.tauri.app/develop/sidecar/)). The standalone
  tree goes in `bundle.resources` and is passed as the `server.js` argument.
- Size: `node.exe` for Node v26.14.0 (current LTS, "Lithium") is 99,791,176
  bytes
  (about 95 MiB) uncompressed, per the `Content-Length` of
  `nodejs.org/dist/v26.14.0/win-x64/node.exe`. The installer compresses it. Add
  the
  standalone tree, which for this app is mostly `next`, React, Prisma and
  libsql.
  Measure the real NSIS output; this note did not build one.
- Compatibility: this is the runtime Next, Prisma and libsql test against.
  Server Actions, route handlers, SSE, `after()` and `child_process` behave as
  they do under `node server.js` in the current Docker image (`Dockerfile.app`).
  Prisma 7 requires Node 20.19.0 or later
  ([Prisma 7 upgrade
  guide](https://www.prisma.io/docs/orm/more/upgrade-guides/upgrading-versions/upgrading-to-prisma-7)).
- Startup: one process, normal module loading from disk. Next 16 cost plus
  `instrumentation.ts` work. Not measured here.

### Option B: Bun `--compile`

- Bun can compile to `bun-windows-x64` and `bun-windows-arm64`, embed files
  under
  a `$bunfs/` path, embed `.node` addons that are `require`d directly, and use
  `--bytecode` to move parsing to build time. It has `--windows-icon` and
  `--windows-hide-console`, which cannot be used when cross-compiling
  ([Bun executables docs, bun-types
  1.3.14](https://app.unpkg.com/bun-types@1.3.14/files/docs/bundler/executables.mdx)).
  The docs give no size figure. The Bun 1.4.5 `bun-windows-x64.zip` release
  asset is
  54,437,990 bytes compressed.
- Next.js is not a supported `--compile` target. A Bun collaborator closed
  [oven-sh/bun#23964](https://github.com/oven-sh/bun/issues/23964) ("Unable to
  compile Next.js custom server into a Bun executable") as expected behaviour:
  `bun build` resolves every `require()` at build time and Next has `require()`s
  for modules that are not installed. Marking them external is the suggested
  workaround. A third-party package, `next-bun-compile`, was offered in the
  thread; it is not from Vercel or Oven.
- The Next.js `adapter-bun` repo says its output is "not a fully self-contained
  Next.js bundle" and boots Next from the project directory and `.next`
  ([nextjs/adapter-bun README](https://github.com/nextjs/adapter-bun)).
- Bun's Next.js guide says Bun "can run Next.js development and production
  servers" with `bun --bun next start`
  ([Bun Next.js guide](https://bun.com/docs/guides/ecosystem/nextjs)). It does
  not cover standalone output or Node API gaps.
- libsql: the native binding loader picks the platform package at run time. Bun
  only embeds addons that are `require`d by a static path, so the dynamic loader
  needs patching (**inference** from the Bun docs above). There is no
  `@libsql/win32-arm64-msvc` package (npm `libsql@0.5.29` optional
  dependencies), so Bun's arm64 target does not help.
- `child_process`, SSE and Server Actions under Bun: no primary source states
  parity for Next 16 on Bun on Windows. Treat as untested.

### Option C: Node SEA

- SEA is "Stability 1.1, Active development". `node --build-sea` arrived in
  v25.5.0. By default the injected script can only `require` built-in modules.
  A read-only virtual file system (`"useVfs": true`) arrived in v26.9.0 and is
  "1.0, Early development". Native addons cannot load from the VFS; you write
  them to a temp file and `process.dlopen()` them. `useVfs` cannot be combined
  with `useCodeCache` or `useSnapshot`
  ([Node SEA docs](https://nodejs.org/api/single-executable-applications.html)).
- What that means for this app (**inference**): the whole standalone tree would
  have to go into the VFS, the libsql `.node` would be extracted to `%TEMP%` on
  every boot (an AV hot spot), and the startup tricks are unavailable once the
  VFS
  is in use. The binary is still `node.exe`-sized. You gain one file and lose a
  stable, documented path.

### Option D: pkg-style tools

`vercel/pkg` is archived. Not evaluated further.

### Feature matrix

<!-- markdownlint-disable MD013 -->

| Feature | `node.exe` + files | Bun `--compile` | Node SEA |
| --- | --- | --- | --- |
| Server Actions, route handlers | Supported (stock runtime) | Untested for Next 16 | Untested (VFS early) |
| SSE / streaming | Supported; no proxy in the path | Untested | Untested |
| `child_process` (`git`, `gh`, `claude`) | Supported; see `.cmd` note below | Untested on Windows | Supported (it is Node) |
| Prisma 7 + `@libsql/client` | Supported; binding traced by Next | Needs loader patch (**inference**) | Needs dlopen-from-temp |
| Single-file output | No | Not for Next (bun#23964) | Only with early VFS |

<!-- markdownlint-enable MD013 -->

## Port selection and readiness

1. In Rust, bind `127.0.0.1:0`, read the port, drop the listener, and pass it as
   `PORT`. There is a small race between drop and Next's bind; on bind failure,
   retry with a new port. `PORT=0` does not work (see `server.js` above).
2. Always pass `HOSTNAME=127.0.0.1`. The `0.0.0.0` default would serve the vault
   to the LAN.
3. Add a cheap route such as `GET /api/health` that returns 200 once
   `instrumentation.ts` `register` has finished and Prisma has connected. Poll
   it
   from Rust with a short per-request timeout and an overall deadline. Show a
   splash window while waiting; create or navigate the main window with
   `WebviewUrl::External("http://127.0.0.1:<port>")` when it answers. The
   localhost
   plugin docs use the same `WebviewUrl::External` pattern and warn that serving
   over localhost "brings considerable security risks"
   ([Tauri localhost plugin](https://v2.tauri.app/plugin/localhost/)).
4. If the page needs Tauri IPC, the capability needs a `remote.urls` entry for
   the
   localhost origin; by default the API is only open to bundled code
   ([Tauri capabilities](https://v2.tauri.app/security/capabilities/)). Prefer
   no
   IPC from the remote page.
5. Origins: Server Actions compare the `Origin` host (with port) to `Host`; a
   mismatch is rejected ([Next.js
   `serverActions`](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions)).
   Loading the app directly from `http://127.0.0.1:<port>` matches, so no
   `allowedOrigins` entry is needed. Use one host name everywhere (`127.0.0.1`,
   not
   a mix with `localhost`) so cookies and the check agree.
6. Auth.js v5 infers the URL from request headers; `AUTH_URL` is "mostly
   unnecessary" ([Auth.js
   deployment](https://authjs.dev/getting-started/deployment)).
   With a dynamic port, do not set `NEXTAUTH_URL`/`AUTH_URL`, and keep the fixed
   port from `.env.example` out of any `.env` or `.env.production` that
   standalone
   copies into the output (Next.js `output` docs, "Environment variable files").

## Shutdown on exit and on crash

What Tauri does today (source: `tauri-apps/plugins-workspace`, branch `v2`,
`plugins/shell`, crate 2.6.0 released 2026-10-28):

- `tauri_plugin_shell::init` kills tracked children on `RunEvent::Exit`.
- `Command::set_process_group(true)` (added in 2.5.0) starts the child suspended
  inside a Windows job object, so `CommandChild::kill` terminates the whole
  tree.
- `Command::kill_on_drop` (added in 2.6.0) kills on drop. It defaults to
  `false`.
- The plugin's `JobObject` doc comment says "Closing it leaves the processes in
  the
  job running." It does not set `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`.

So a clean exit is covered, but if the Tauri process crashes or is killed from
Task Manager, `RunEvent::Exit` never fires and `node.exe` plus any `git` or
`claude` children it spawned keep running. Two fixes, use both:

- **OS-level:** create your own job object with
  `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`,
  which "causes all processes associated with the job to terminate when the last
  handle to the job is closed"
  ([JOBOBJECT_BASIC_LIMIT_INFORMATION](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-jobobject_basic_limit_information)).
  Hold the handle for the app's lifetime. The kernel closes it when the Tauri
  process dies for any reason. Children inherit the job unless breakaway is
  allowed
  (same page). Spawn with `std::process::Command` or `CREATE_SUSPENDED` and
  assign
  before resuming, as the shell plugin does.
- **Child-side:** have a tiny wrapper (or `instrumentation.ts`) exit the Node
  process when `process.stdin` ends. The pipe closes when the parent dies, with
  no polling.

Graceful stop: Next drains in-flight requests and `after()` callbacks on
`SIGINT`
or `SIGTERM` ([Next.js
self-hosting](https://nextjs.org/docs/app/guides/self-hosting)).
On Windows, `CommandChild::kill` and job termination are hard kills
(`TerminateProcess`), so Next's signal handlers never run. To drain, send a
shutdown
message on stdin (or a token-protected local HTTP call), give it a few seconds,
then terminate the job. SQLite in WAL mode survives the hard-kill fallback.

## Windows-specific problems

- **Firewall prompts.** Bind `127.0.0.1`. The prompt is tied to listening on a
  network-reachable interface, and Next's default `0.0.0.0` is exactly that
  (**unverified**: no Microsoft page found that states the rule for
  loopback-only
  listeners; reports agree in practice). Test on a clean VM with the firewall
  on.
- **AV and SmartScreen.** Sign the installer and every executable in it. The
  Tauri Windows signing page covers the installer, says EV no longer gives
  instant
  SmartScreen reputation, and supports Azure Artifact Signing through
  `signCommand` ([Tauri Windows
  signing](https://v2.tauri.app/distribute/sign/windows/)).
  It does not say whether `externalBin` binaries are signed; check the built
  `node-*.exe`, and if it carries Node's own signature, do not modify it. Avoid
  designs that write executables or `.node` files to `%TEMP%` at run time (Bun
  embedded addons, SEA `dlopen`), which AV products watch.
- **Long paths.** `MAX_PATH` is 260. Lifting it needs both the
  `LongPathsEnabled` registry value and a `longPathAware` manifest entry
  ([Microsoft: Maximum path
  length](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)).
  You control neither on a user's machine. NSIS installs per-user under
  `%LOCALAPPDATA%` by default
  ([Tauri Windows
  installer](https://v2.tauri.app/distribute/windows-installer/)),
  so the resource path prefix is long before `node_modules` starts. Keep the
  product name and identifier short, and add a build check that fails when the
  longest path in `standalone` plus a generous install prefix nears 260.
- **`.cmd` shims.** `execFile` cannot run `.bat` or `.cmd` files on Windows
  ([Node `child_process`](https://nodejs.org/api/child_process.html), "Spawning
  .bat and .cmd files on Windows"). npm-installed CLIs such as `claude` are
  usually `.cmd` shims, so `execFile("claude", ...)` in
  `src/lib/ai/providers/claude-cli.ts` will fail there (**inference**). Resolve
  the
  real executable or spawn `cmd.exe /c` with validated arguments. Also pass
  `windowsHide: true` (default `false`, same page) so each `git` call does not
  flash a console window.
- **Windows on ARM.** No `@libsql/win32-arm64-msvc` package exists, so ship the
  x64
  build and run under emulation.
- **WebView2.** Default `downloadBootstrapper` adds 0 MB but needs internet on
  machines without the runtime; `offlineInstaller` adds about 127 MB (Tauri
  Windows installer page).

## Recommendation

Use **Option A**: stock signed `node.exe` (current LTS) as the only
`externalBin`,
the `.next/standalone` tree plus `public` and `.next/static` as `resources`, and
a
Rust launcher that:

1. picks a free port and sets `PORT`, `HOSTNAME=127.0.0.1`, `DATABASE_URL`
   (under
   the app data directory) and an Auth.js secret generated on first run;
2. spawns Node inside a kill-on-close job object with `windowsHide`;
3. polls `/api/health`, then loads `http://127.0.0.1:<port>`;
4. on exit, asks Node to drain over stdin, then terminates the job.

Tradeoffs:

- **Bigger installer.** About 95 MiB of uncompressed `node.exe` before
  compression,
  plus `node_modules`. Bun saves some bytes but does not support Next.
- **Files on disk.** The install directory holds the readable app source. That
  is
  fine for a single-user local app with no secrets in the bundle.
- **Startup.** Node cold start plus `instrumentation.ts` (OpenTelemetry init,
  recovery sweeps). Consider skipping OTel when no Langfuse key is set.
- **Upkeep.** Node security releases mean rebuilding the installer.

Revisit Bun only if Vercel or Oven ships first-party Next.js compile support,
and
SEA only when its VFS leaves "Early development" and supports native addons.

## Open questions to settle with a spike

- Measure installer size and time to first paint for Option A on a clean Windows
  11
  VM, with and without OTel.
- Confirm no firewall prompt with `HOSTNAME=127.0.0.1` on a VM with the firewall
  on.
- Confirm `execFile("claude")` failure and pick the fix.
- Confirm the built `node-x86_64-pc-windows-msvc.exe` keeps a valid signature
  after
  `tauri build`.
