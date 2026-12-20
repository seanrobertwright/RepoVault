<p align="center">
  <img src="public/Readme.jpg" alt="RepoVault" width="800" />
</p>

<h1 align="center">RepoVault</h1>

<p align="center">
  Your personal GitHub repository manager — organize starred, forked, and owned repos by purpose and tech, with context you add yourself.
</p>

---

## Overview

RepoVault pulls in your GitHub repositories and gives you the tools to actually make sense of them. If you've ever starred hundreds of repos and then completely forgotten why, this is for you.

It is one program, written in **Rust**, that serves a **React and Vite** UI and its API. It runs as a self-hosted web app, in Docker or straight from the source, and as a Windows desktop app. There is no Node server, no Python service and no ORM: the Rust server keeps everything in one SQLite file. You can group repos into collections, tag them, compare them side-by-side, track trending projects, and let the AI Scout suggest new repos based on your interests — all from a single dashboard with a slick cyberpunk-inspired UI.

![Dashboard](public/screenshots/dashboard.png)

## Installation

### Prerequisites (all methods)

- A **GitHub account** with an OAuth App configured (see [Configuration](#configuration))

### Option 1 — From the source

**Requirements:** [Rust](https://rustup.rs/), Node.js 20+ and npm. Node only builds the UI and runs its development server; the app itself doesn't need it.

1. **Clone the repo**

   ```bash
   git clone https://github.com/your-username/repovault.git
   cd repovault
   ```

2. **Install the UI's dependencies**

   ```bash
   npm ci
   ```

3. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Open `.env` and fill in your `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. See [Configuration](#configuration) for details.

4. **Start the development server**

   ```bash
   npm run dev
   ```

   This starts the UI's development server on port 6809 and the Rust server behind it on port 6811, with the settings in `.env`. The UI's server passes every request below `/api`, and `/healthz`, to the Rust server. The Rust server keeps its data in the repository's folder: the database `dev.db`, its `backups` and the `master-key` file, which Git ignores. It creates the database on its first start.

5. **Open the app**

   Navigate to [http://localhost:6809](http://localhost:6809) and sign in with GitHub.

### Option 2 — Docker

**Requirements:** Docker and Docker Compose

1. **Clone the repo**

   ```bash
   git clone https://github.com/your-username/repovault.git
   cd repovault
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Fill in `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `AUTH_ALLOWED_GITHUB_LOGINS` in `.env`. The Docker Compose file reads these automatically. The container listens on every address inside Docker, so Docker Compose stops with a message when the allowlist isn't set.

3. **Start the containers**

   ```bash
   docker compose up -d
   ```

   The Compose file pulls the published image, `ghcr.io/seanrobertwright/repovault`, at the exact version it names. There is no `latest` tag. It starts these services:

   | Service | Container | Port | Description |
   |---------|-----------|------|-------------|
   | **volume-owner** | generated | none | Runs once before the app: gives the files in the volumes to the user the app runs as, then exits |
   | **app** | `Repo-Vault` | `6809` | The Rust server, with the UI and the API |
   | **searxng** | `repovault-searxng` | none | Web search for the AI Scout |

   The app runs as user `10001`, with a read-only filesystem, a temporary `/tmp`, no capabilities and no new privileges. Its health check runs `repovault healthcheck`. To build the image yourself instead, run `docker build -f Dockerfile.app -t ghcr.io/seanrobertwright/repovault:<version> .` with the version the Compose file names.

   The image has no AI command-line tools. To use `claude`, `codex` or `gh` on the web, build your own image with them from `Dockerfile.cli`, as [An image with the AI command-line tools](docs/cli-image.md) describes. We don't publish that image, and the tools work only while the allowlist has exactly one person.

   The database is persisted in a Docker volume (`db_data`), so your data survives container restarts and [upgrades](#upgrading).

4. **Open the app**

   Navigate to [http://localhost:6809](http://localhost:6809) and sign in with GitHub.

5. **View logs / stop**

   ```bash
   docker compose logs -f        # follow logs
   docker compose down            # stop containers
   docker compose down -v         # stop and delete volumes (resets database and its backups)
   ```

#### Upgrading

Moving from 1.x to 2.0.0? Follow [the upgrade guide](docs/upgrading-to-2.md). It starts with installing 1.1.0, the last version that runs on Node, and covers the allowlist that Compose now requires and `--remove-orphans`, which removes the Python agent's container.

Between later versions, get the new Compose file, then pull and restart:

```bash
git pull
docker compose pull
docker compose up -d --remove-orphans
```

The first start of 2.0.0 adopts the 1.1.0 database in place, in one start:

- It checks that the tables are the ones 1.1.0 made. If they aren't, it lists the differences, stops and leaves the file as it was.
- It backs the database up into `backups` in the data folder, then migrates it. If a step fails, the database stays as it was.
- It signs everyone out once: sessions from 1.x are deleted, and each person signs in with GitHub again.
- It encrypts the stored GitHub tokens with the master key. A start that is cut short finishes the job the next time.
- With one user, the saved AI settings, usage and search data become theirs. With several, each person keeps the provider choice but enters their own AI key, old usage counts for nobody, and AI search data is made again. The old shared AI tables and the GitHub response cache are dropped.

> [!WARNING]
> **Backups taken before the upgrade still hold GitHub tokens in plain text.** That includes the backup that 2.0.0 itself takes in `backups` before it migrates, named `repovault-<UTC time>-before-upgrade.db`, the backups that 1.x kept in the same folder, and any copy of `dev.db` you made yourself. Once 2.0.0 works, delete them or keep them somewhere only you can read. Revoking RepoVault's access on GitHub and signing in again also makes the old tokens useless.

**Backups** are in `/app/data/backups`, on the same `db_data` volume. Before each upgrade that changes the database, the server saves one, and keeps the last three. They hold your data and, from 2.0.0 on, encrypted GitHub tokens that the master key opens, so store copies safely.

## Usage

RepoVault is organized into several feature areas, each accessible from the sidebar navigation. Here's what each one does and how to get the most out of it.

### Dashboard

The dashboard is your home base. It shows all your saved GitHub repos at a glance — starred, forked, and your own — with live stats and quick filters. Think of it as your repo command center.

![Dashboard View](public/screenshots/dashboard.png)

- **Filter chips** let you toggle between starred, forked, and your own repos
- **Search bar** for finding repos by name or description
- **Sort dropdown** to order by stars, name, date updated, or date added
- **Auto-sync** keeps your repo data fresh on a configurable interval
- **Last synced** timestamp shows when data was last pulled from GitHub

### Trending

Discover what's hot on GitHub without leaving the app. The Trending page has two modes: **For You** (personalized based on your interests) and **Explore** (general trending repos across GitHub).

![Trending](public/screenshots/trending.png)

- Browse trending repos with star counts, descriptions, and language breakdowns
- **Sort options** to filter by different time ranges and criteria
- **Inline save** — star or add repos to collections right from the trending feed
- Personalized recommendations learn from your existing starred repos

### Collections

Collections let you group repos into themed buckets — think "ML Tools", "Design Inspiration", or "Weekend Projects". Each collection gets a color-coded label so you can spot them at a glance.

![Collections](public/screenshots/collections.png)

- **Create collections** with custom names and color labels
- **Drag-and-drop** to reorder repos within a collection
- **Add/remove repos** from any collection via the repo detail view
- Color-coded labels make it easy to visually distinguish between collections

### Projects

Projects are similar to collections but designed for grouping repos that are part of a larger initiative. If you're building something that spans multiple repos, Projects keeps them organized together.

![Projects](public/screenshots/projects.png)

- **Create project groups** to organize related repositories
- **Drag-and-drop reorder** to arrange repos in the order that makes sense to you
- **Per-project repo management** — add, remove, and rearrange repos within each project

### Tags

Tags give you a lightweight way to categorize repos. Some tags are auto-generated based on repo metadata (language, topics), and you can add your own custom tags too.

![Tags](public/screenshots/tags.png)

- **Auto-generated tags** from repo languages and GitHub topics
- **Custom tags** you create with your own color choices
- **Filter by tag** to quickly narrow down your repo list
- Color-coded for visual scanning

### AI Scout

The AI Scout is your personal repo discovery assistant. It answers with the AI provider you chose in Settings → AI, knows only your own repos, tags and feedback, looks repos up on GitHub, and searches the web when a SearXNG address is set. Its answers stream in as they're written, and you can stop one at any time. Chat with it like you would any AI assistant.

![AI Scout](public/screenshots/scout.png)

- **Chat interface** — describe what you're looking for and get tailored suggestions
- **Smart recommendations** based on your starred repos and interests
- **Save suggestions** directly to your repo list or collections
- Responses include repo descriptions, star counts, and why the AI thinks you'd like them

### All Repos

A straightforward flat list of every repo you've saved. No grouping, no hierarchy — just a searchable, sortable list of everything in your vault.

![All Repos](public/screenshots/all-repos.png)

- **Complete flat list** of all saved repos in one view
- **Search** by name, description, or language
- **Sort** by stars, name, date updated, or date added

### Compare

Want to evaluate two or more repos side-by-side? The Compare page lets you stack them up across key metrics so you can make informed decisions about which library or tool to use.

![Compare](public/screenshots/compare.png)

- **Side-by-side comparison** of selected repos
- Metrics include stars, forks, language breakdown, and recent activity
- Add or remove repos from the comparison at any time

### Settings

The Settings page is where you configure your RepoVault experience. Adjust sync behavior, pick your theme, and dial in the glow intensity.

![Settings](public/screenshots/settings.png)

- **GitHub sync interval** — set how often RepoVault pulls fresh data from GitHub
- **Theme selection** — choose from 6 cyberpunk-inspired themes (see [Themes & Customization](#themes--customization))
- **Glow intensity** — control how much the UI glows (Off, Light, Medium, Heavy)

### About

The About page shows the version you run, RepoVault's licence and the licences of the software in it. It also links to the [privacy note](src/components/about/privacy-note.md), which says what RepoVault keeps, what leaves your machine, and when.

## Tech Stack

| Technology | Purpose |
|------------|---------|
| Rust ([axum](https://github.com/tokio-rs/axum), [sqlx](https://github.com/launchbadge/sqlx)) | The server: the API, sign-in, the database, GitHub, AI providers and background work |
| [SQLite](https://sqlite.org/) | The database, one file in the data folder |
| [Tauri](https://tauri.app/) | The Windows desktop app |
| [Vite](https://vite.dev/) + [TanStack Router](https://tanstack.com/router) | Builds the static UI and routes its pages |
| [React 19](https://react.dev/) | UI library |
| [TypeScript](https://www.typescriptlang.org/) | Type safety in the UI, with types generated from the Rust API |
| [shadcn/ui](https://ui.shadcn.com/) + [TheGridCN](https://thegrid.cn/) | Component system with cyberpunk theming |
| [Tailwind CSS v4](https://tailwindcss.com/) | Utility-first styling |
| [Shiki](https://shiki.matsu.io/) | Syntax highlighting for code views |
| [react-markdown](https://github.com/remarkjs/react-markdown) | Markdown rendering |
| [KaTeX](https://katex.org/) + [Mermaid](https://mermaid.js.org/) | Maths and diagrams in READMEs |
| [Monaco](https://microsoft.github.io/monaco-editor/) | Code editor |
| [Zustand](https://zustand-demo.pmnd.rs/) | Client-side state management |
| [SearXNG](https://docs.searxng.org/) (optional) | Web search for the AI Scout |

## Configuration

The server reads its settings from environment variables and flags, listed under [The Rust server](#the-rust-server). It doesn't read `.env` itself: `npm run dev` and Docker Compose pass it on. Copy `.env.example` to `.env` and fill in at least these:

| Variable | Description | Required |
|----------|-------------|----------|
| `REPOVAULT_PUBLIC_URL` | The address people open, such as `http://localhost:6809`. It builds GitHub's callback address, and a request that changes something must come from a page at exactly this address. `NEXTAUTH_URL` is read too, with a warning. | No |
| `GITHUB_CLIENT_ID` | Your GitHub OAuth App Client ID. `GITHUB_ID` is read too. The server stops without it. | Yes |
| `GITHUB_CLIENT_SECRET` | Your GitHub OAuth App Client Secret. `GITHUB_SECRET` is read too. The server stops without it. | Yes |
| `AUTH_ALLOWED_GITHUB_LOGINS` | GitHub logins and numeric IDs that may sign in, separated by commas. A login stands for the account that first signs in with it, so renaming an account neither gains nor loses access. Each start ends the sessions of people no longer on the list. Empty lets anyone in, which the server allows only when it listens on loopback. | Before exposing it, and in Docker |

<details>
<summary><strong>Setting up GitHub OAuth</strong></summary>

1. Go to [GitHub Developer Settings](https://github.com/settings/developers)
2. Click **New OAuth App**
3. Set the **Authorization callback URL** to `http://localhost:6809/api/auth/callback/github`
4. Copy the **Client ID** and **Client Secret** into your `.env` file

</details>

The **sync interval** (how often RepoVault fetches fresh data from GitHub) is configurable in-app via the Settings page — no environment variable needed.

## Themes & Customization

RepoVault ships with 6 cyberpunk-inspired themes, each built on the oklch color space for perceptual uniformity. Switch themes from the sidebar.

| Theme | Color | Vibe |
|-------|-------|------|
| **Tron** | Cyan | The default — clean, techy, electric |
| **Ares** | Red | Bold and aggressive |
| **Clu** | Amber | Warm, golden, retro-futuristic |
| **Athena** | Emerald | Calm, natural, focused |
| **Aphrodite** | Pink | Soft, playful, vibrant |
| **Poseidon** | Blue | Deep, oceanic, professional |

![Themes](public/screenshots/themes.png)

### Glow Intensity

The UI features a signature neon glow effect on cards, buttons, and interactive elements. You can control the intensity from the sidebar:

| Level | Effect |
|-------|--------|
| **Off** | No glow — clean and minimal |
| **Light** | Subtle glow on hover only |
| **Medium** | Default — visible glow at rest, stronger on hover |
| **Heavy** | Maximum glow — full cyberpunk mode |

Both theme and glow preferences are saved to your account and persist across sessions.

## Contributing

Contributions are welcome! Here's how to get started:

1. **Fork** the repository
2. **Create a branch** for your feature or fix:

   ```bash
   git checkout -b feature/your-feature-name
   ```

3. **Make your changes** and run the [same checks as CI](#checks)

4. **Submit a pull request** with a clear description of what you changed and why

### The UI

The UI is static files, built with Vite and TanStack Router. Its pages and routes are in `src/shell`, and its components in `src/components`.

```bash
npm run dev    # the UI on http://localhost:6809, with the Rust server behind it on port 6811
npm run build  # the UI in dist/, which the Rust server serves
```

Stop anything else on port 6809 first, including the Docker container. GitHub sign-in comes back to that port.

The Rust server serves the built UI from `REPOVAULT_UI_DIR`:

- Files with a hash in their name can be cached for a year.
- `index.html` is never cached. Every address outside `/api` that has no file gets it, and the UI's router takes over from there.
- Unknown addresses below `/api` get a `404`.

Lint fails when UI code imports Next.js, which RepoVault no longer has. Links, navigation and the session come from `link.tsx`, `navigation.ts` and `session.ts` in `src/shell`.

The UI loads no scripts, styles or fonts from other sites, and its Content Security Policy blocks any that slip in. Only images may come from other hosts. `src/shell/security-headers.json` holds that policy and the other security headers. The Rust server and `vite preview` both send them from that file. The licences of Orbitron, Rajdhani and Fira Code are in `public/licenses/fonts`.

### Licences and privacy

Each build of the UI writes `dist/third-party-notices.txt`, which the About page shows. It holds the licences of the npm packages in the bundle and of the Rust crates. The build and CI fail when a licence isn't on the allowlist.

- `scripts/licences/policy.json` holds the allowlist and the exceptions. Each exception needs a reason.
- If a package comes without its licence file, add the one from its repository to `scripts/licences/texts`.
- `src/generated/rust-notices.json` holds the licences of the crates, so that building the UI doesn't need Rust. After you change a crate, run `npm run generate:notices`. It needs [cargo-about](https://github.com/EmbarkStudios/cargo-about), in the version that `.github/workflows/ci.yml` names.

A pull request that makes RepoVault contact a new outside service must update the [privacy note](src/components/about/privacy-note.md).

### The Rust server

One Rust program serves the API and the UI. It needs [Rust](https://rustup.rs). From the root of the repo:

```bash
npm run build
cargo run --package repovault-server -- --data-dir ./target/data               # http://localhost:6809
cargo run --package repovault-server -- --data-dir ./target/data healthcheck   # fails unless that server is ready
```

Each setting is an environment variable. Most have a flag too, and the flag wins. The server doesn't read `.env`. An empty or invalid value stops it, except that an empty `AI_ENCRYPTION_KEY`, `DEPLOYMENT_MODE` or default AI key counts as none.

| Variable | Flag | Default | Description |
|----------|------|---------|-------------|
| `REPOVAULT_DATA_DIR` | `--data-dir` | `/app/data` | Folder for the database, which is `dev.db`. It's created if it's missing. Only one server can use it at a time. |
| `REPOVAULT_UI_DIR` | `--ui-dir` | `dist` | Folder with the built UI |
| `REPOVAULT_BIND_ADDRESS` | `--bind-address` | `127.0.0.1` | IP address to listen on |
| `REPOVAULT_PORT` | `--port` | `6809` | Port to listen on, from 1 to 65535 |
| `REPOVAULT_PUBLIC_URL` | `--public-url` | `http://localhost:<port>` | Address people open in their browser, without a path. `NEXTAUTH_URL` works too, with a warning. Settings of the Node version that do nothing now are named in one warning when the server starts. |
| `LOG_LEVEL` | `--log-level` | `info` | `error`, `warn`, `info` or `debug` |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | none | none | The GitHub OAuth App. `GITHUB_ID` and `GITHUB_SECRET` work too. |
| `AUTH_ALLOWED_GITHUB_LOGINS` | none | the saved allowlist | GitHub logins and numeric IDs that may sign in, separated by commas. When it names anyone, each start saves it as the allowlist and the Settings → Instance page can't change it. Empty counts as not set, and the list saved on that page applies. The server stops when the allowlist that applies is empty and the bind address isn't loopback. |
| `REPOVAULT_MASTER_KEY` | none | the `master-key` file | Key that protects stored credentials, as 64 hexadecimal digits. Make one with `openssl rand -hex 32`. |
| `AI_ENCRYPTION_KEY` | none | none | Key that the Next.js version used. The first start with it stores the saved AI keys again under the master key, and you can then remove it. A database with one user gives that user the saved key; with several, nobody gets it, and each person enters their own. |
| `DEPLOYMENT_MODE` | none | `local` | `remote` when people reach the server over the internet. It then offers no AI provider that uses the host's own sign-ins, and refuses AI addresses on private networks. |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY` | none | none | AI keys for everyone without one of their own. Each is sent only to its provider's own address, and each call counts toward the daily limit of the person who made it. `GOOGLE_GENERATIVE_AI_API_KEY` works for Gemini too. |

The **Settings → Instance** page saves the instance settings in the database: the SearXNG address, where the AI command-line tools are, Langfuse, and the allowlist. Each has an environment variable too, which wins over the saved value and makes its field read-only, with the label "Set by environment". An empty variable counts as not set, and a malformed one stops the server.

| Variable | Setting |
|----------|---------|
| `SEARXNG_URL` | SearXNG address, http or https. Without one, Scout leaves out web search, searches GitHub only, and its page says how to turn web search on. `docker compose -f docker-compose.dev.yml up -d` runs one on port 8888 for development. |
| `REPOVAULT_CLAUDE_PATH`, `REPOVAULT_CODEX_PATH`, `REPOVAULT_GH_PATH` | Full path of `claude`, `codex` or `gh`, when it isn't found by itself |
| `LANGFUSE_BASE_URL`, `LANGFUSE_PUBLIC_KEY` | Langfuse address and public key. Only when the address and both keys are set does each AI call go to that address as a trace, with its model, token counts and estimated cost. AI keys, GitHub tokens and session cookies are left out. |
| `LANGFUSE_SECRET_KEY` | Langfuse secret key. The page saves it encrypted with the master key and never shows it again. |
| `AUTH_ALLOWED_GITHUB_LOGINS` | The allowlist, as above |

On the web, the page can be changed only while exactly one person is on the allowlist, because a CLI path is a program the server runs and Langfuse receives prompts. With an empty allowlist, or more than one person on it, the page is read-only, says why, and the settings come from environment variables. The server refuses a change from anyone else too. On desktop, the owner can always change them. Saving an allowlist ends the sessions of people it no longer lets in, and the page warns before a change that would sign you out or leave the page read-only.

Without `REPOVAULT_MASTER_KEY`, the first start makes a random key and keeps it in the file `master-key` in the data folder. On Linux and macOS, only the server's user can read that file. On Windows, the folder's permissions apply. Back the key up with the database: without it, stored credentials, such as GitHub tokens and AI keys, count as not set and have to be entered again.

To keep the data from a Node version, run 1.1.0 on it first, stop it, then put its `dev.db` in the data folder, with `dev.db-wal` if there is one. The server changes the file so that the Node version can no longer use it, so use a copy.

- Its tables must match the newest Prisma migration of 1.1.0. If they don't, the server lists the differences, stops and leaves the file as it was. It also refuses a database that a newer version has used. The only change it makes to a refused file is to undo a write that a crash or power cut ended, if there is one.
- Before it changes an existing database, it saves a copy in the `backups` folder, named `repovault-<UTC time>-before-upgrade.db`, and keeps the last three. If a change fails, the database stays as it was.
- [Upgrading](#upgrading) says what else the first start changes. Backups taken before it still hold plain-text GitHub tokens.

`GET /healthz` returns `{"status":"ok"}`, or a `503` with `{"status":"unavailable"}` when the database doesn't answer.

- `crates/core` holds the domain logic and the database, and knows nothing about HTTP. `crates/server` holds the API and the program. `crates/desktop` holds the [desktop app](#the-desktop-app).
- Migrations are in `crates/core/migrations`. The first is the schema of the last Node version. Never edit one that has been released.
- `src/generated/api-types.ts` is generated from `crates/server/src/api.rs` with `npm run generate:types`.
- It sends the security headers in `src/shell/security-headers.json`. The desktop build adds the addresses of Tauri's IPC to the policy.

### The desktop app

`crates/desktop` shows the same UI and API in a Windows window, with [Tauri](https://tauri.app). It needs Windows 10 or 11 with WebView2, which Windows 11 has, and [Rust](https://rustup.rs) with the Visual Studio C++ build tools.

```bash
npm run desktop  # builds the UI, then the app, and opens it
```

The desktop app signs in with its own GitHub OAuth App, not the web server's. Its callback URL is `http://127.0.0.1/api/auth/callback/github`, because GitHub lets a loopback callback use any port. Set `REPOVAULT_DESKTOP_GITHUB_CLIENT_ID` and `REPOVAULT_DESKTOP_GITHUB_CLIENT_SECRET` when you build the app, and they're built into it. A development build also reads them when it starts, so you can use your own OAuth App without building again. Without them, the app starts but can't sign anyone in. Anyone can read the secret in the program, so PKCE is what keeps a sign-in safe.

- Signing in opens GitHub in the system browser, and listens on a random port of `127.0.0.1` for up to five minutes for GitHub to send the browser back. Only one sign-in runs at a time: starting another ends the one before. Then the browser says you can close the tab, the port closes and the window comes to the front.
- The login page gets a one-time code, which works once, for one minute, for that sign-in only, and exchanges it for the session cookie. Neither the session token nor the GitHub token reaches the UI's scripts.
- The first GitHub account that signs in owns the app, and no other account can sign in. The database holds one owner at most.
- The session cookie lasts 30 days of use, like the web's, and the window keeps it across restarts.
- Until an account owns the app, the login page offers to import the web version's database once, chosen in the system's file dialog through the `import_database` command. Stop the web version first. The database must pass the same schema check as an adopted one and have exactly one user, whose GitHub ID comes from the linked GitHub account. Anything else is refused with the reason, and nothing changes. The file is copied with its `-wal` and `-journal` files, so the original is never changed, and the rows move in one transaction. Its sessions, GitHub tokens and allowlist are dropped. Its saved AI keys are kept only if you enter its old `AI_ENCRYPTION_KEY` with the import. Without it, they count as not set.
- After an import, only the imported user's GitHub account can sign in, and it becomes the owner of the imported data. Another account is refused, and the login page then offers to discard the import and start fresh.

- The window loads everything from `http://app.localhost`, which is a custom scheme and not a server. Each request goes straight to the `Router` in `crates/server`, so no port is open. Requests for another host get a `421`.
- The database, the WebView2 profile and the window's last place are in `%LOCALAPPDATA%\com.repovault.desktop`. `REPOVAULT_DATA_DIR` names another folder.
- The master key is in Windows Credential Manager, as `master-key.com.repovault.desktop`. Without it, stored credentials count as not set and have to be entered again.
- The UI can use only our own commands, and none of Tauri's. To add one, register it in `configure` in `crates/desktop/src/lib.rs`, list it in `build.rs`, and allow it in `capabilities/main.json`. It's refused until all three have it.
- Links to other sites open in the system browser, and only `http`, `https` and `mailto` ones.
- When a sync, a classification or a security scan that took 30 seconds or more finishes or fails while the window is minimised or not in focus, Windows shows a notification. It names the repo and how the work ended, and nothing else. A sync and the classification it starts give one notification, when the classification ends. Cancelled work gives none. Clicking it brings the window to the front. The app sends it from Rust, so the UI needs no permission for it, and each user can turn notifications off under Settings → Notifications. A development build sends them under PowerShell's name, because Windows knows the app's own ID only from the shortcut the installer makes.
- Files are saved in the Downloads folder. An API response over 50 MB can't reach the window, so a link to a file from the API needs the `download` attribute. `src/shell/desktop.ts` then saves it with the `save_response` command.
- A job's log from `GET /api/github/actions/jobs/{jobId}/logs` comes whole, as text in JSON, so a very long log can pass that 50 MB limit. #76 decides how the desktop app handles it. An artifact never passes through the API: its route answers with GitHub's signed address, which opens in the system browser.

#### Updates

The desktop app updates itself with Tauri's updater plugin, driven from Rust in `crates/desktop/src/updates.rs`. The UI can't use the plugin's own commands. It has only `update_settings`, `set_automatic_updates`, `check_for_update` and `install_update`, which the About page uses.

- The app checks shortly after it starts and once a day, unless the user turns that off on the About page. The choice is kept in `updates.json` in the data folder. **Check now** works either way.
- A check downloads only the manifest. When it finds a newer version, the app offers it in a system dialog, with the release notes as plain text. The About page shows the notes as text too.
- Nothing else downloads until the user chooses **Update and restart**. If a sync, scan or Scout answer is running, the app says so first, and the user may keep working. Then it downloads the update and checks its signature, stops the work and closes the database as quitting does, and starts the installer, which opens the new version.
- An update whose signature is missing or wasn't made with the release key is refused, with a message that says so, before anything stops.
- Without a connection, or when the update server doesn't answer, a check started by the app is only logged, and **Check now** says what went wrong. Nothing waits for it.
- Set `REPOVAULT_UPDATE_MANIFEST` to the manifest's `https` address and `REPOVAULT_UPDATER_PUBLIC_KEY` to the public key that `cargo tauri signer generate` prints, when you build the app, and they're built into it. Without both, the app can't update, and says so on the About page. The release workflow builds the app with the releases repo's manifest and the variable `UPDATER_PUBLIC_KEY`, then signs the installer with `cargo tauri signer sign`, which writes its `.sig` file. See [docs/releasing.md](docs/releasing.md).
- `crates/desktop/tests/updates.rs` runs the commands against a local manifest: no update, an update, a wrong signature, a missing one, and no connection. The installer and the dialogs are stand-ins there.

#### The installer

```bash
npm run build:installer  # writes RepoVault_<version>_x64-setup.exe to target/release/bundle/nsis
npm run test:installer   # builds it, then installs, updates and uninstalls it on this computer
```

Both need [Tauri's CLI](https://tauri.app/reference/cli/), in the version that `.github/workflows/ci.yml` names: `cargo install tauri-cli --version <version> --locked`. The test also needs 7-Zip. It refuses to start on a computer that has RepoVault, its data, its master key or its registry key, because it deletes all of them. It opens windows and presses their buttons.

- It installs for one user, in `%LOCALAPPDATA%\RepoVault`, without an admin prompt. It installs WebView2 if it's missing, which needs the internet. It refuses to replace a newer version, and doesn't offer to uninstall it.
- Nothing has a Windows code signature, so Windows warns about the installer.
- Uninstalling keeps the data folder and the master key, so a new install goes on with them. A box in the uninstaller deletes both. An update never does. For a silent uninstall, `/S` keeps them and `/S /DELETEAPPDATA` deletes them.
- The folder that `REPOVAULT_DATA_DIR` names is never deleted. If it's inside the default data folder, all of the default folder is kept. The box still deletes the master key, so stored credentials in the folder that is kept have to be entered again. The uninstaller only knows the variable if it's set for your Windows account, not just in a terminal.
- Uninstalling doesn't revoke RepoVault's access on GitHub, and doesn't sign you out of AI CLIs.
- `crates/desktop/tauri.installer.conf.json` configures it. `crates/desktop/installer` holds our additions to the installer that Tauri generates, and its texts. They depend on Tauri's template, so run the test after you update the CLI.
- `scripts/installer/check.ps1` takes any two installers, such as the last release and a new one.

### Checks

Every pull request runs these, and `ci-ok` passes only when all the ones it needed have passed. A pull request that changes only documentation runs only the last group. The Rust checks and the installer test run on Windows only when a file that `WINDOWS_INPUT` in `scripts/ci/changed-jobs.mjs` names changes. The installer also brings the UI, but npm packages and most files of the UI aren't in that list. A push to `master` runs everything.

```bash
# Frontend (after npm ci)
npm run type-check
npm run lint
npm test
npm run build

# API contract (builds the Rust server and tests it over HTTP)
npm run contract
npm run contract:coverage        # lists the handlers, and fails on one without every kind of case

# Rust (on Linux and macOS, add --exclude repovault-desktop after --workspace)
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked  # also fails when the generated types are out of date
npm run generate:notices -- --check  # licences of the crates (needs cargo-about)
npm run test:installer           # installs and uninstalls the desktop app (Windows only)

# Docker image (needs Docker)
npm run test:docker              # builds the app and CLI images; checks them, the Compose file and an upgrade from 1.x

# Hygiene
npm run check:text               # text that must never be committed
npm run lint:md                  # Markdown
npm run check:licences           # licences of the npm packages
npm run check:advisories         # new high or critical npm advisories
```

The browser tests run each night instead, when `master` has changed. A failed run opens an issue.

```bash
npx playwright install chromium  # once
npm run test:e2e                 # builds the UI and the Rust server, and tests them as they ship
npm run test:e2e:shell           # the UI with its security policy on, and a made-up API
```

To run the first hygiene check before each commit, turn on the hook once per clone: `git config core.hooksPath .githooks`.

CI also scans the Git history for secrets with [gitleaks](https://github.com/gitleaks/gitleaks).

- **Tests never touch your database.** The Rust tests and the contract suite use throwaway data folders. `npm run test:e2e` uses `e2e/data` and starts its own server on port 6809, so stop `npm run dev` first.
- **The contract suite** checks the API over HTTP. See [contract/README.md](contract/README.md) before you add or change an API handler.
- **Known advisories** are listed in `scripts/ci/known-advisories.json`. Remove entries as dependencies are upgraded.

### Releases

A version tag `vX.Y.Z` makes a draft of the desktop installer, with its signed update files, in the public releases repo, and of the Docker image under the tag `X.Y.Z-candidate`. The **Publish** workflow releases both. [docs/releasing.md](docs/releasing.md) covers the setup, releasing and publishing, trial releases, and what to do when a release goes wrong: stopping a bad release, restoring a backup and replacing a leaked updater key.

## License

This project is released under the [MIT License](LICENSE).
