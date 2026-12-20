# An image with the AI command-line tools

The published image, `ghcr.io/seanrobertwright/repovault:<version>`, has no AI
command-line tools. `Dockerfile.cli` adds three to it, for the Claude Code CLI, OpenAI
Codex CLI and GitHub Models providers:

- `claude` (Claude Code), from Anthropic;
- `codex` (OpenAI Codex), from OpenAI's GitHub releases;
- `gh` (GitHub CLI), from GitHub's releases.

It doesn't include `agy` (Antigravity), which RepoVault runs only on desktop.

**You build this image yourself. We don't publish it**, because each program comes under
its maker's own terms. [AI command-line tools](ai-command-line-tools.md) describes how
RepoVault runs the programs.

## Who may use it

The programs use the sign-ins saved in the container, which belong to one person. So on
the web, RepoVault lets them run only while **the allowlist has exactly one person**:
`AUTH_ALLOWED_GITHUB_LOGINS` names one GitHub login or ID. With more than one, every user
sees why the programs are off and uses an API key instead. `DEPLOYMENT_MODE=remote` hides
them too.

## Build it

Build it from the same version as the image your Compose file names. It starts from that
published image, so the app inside is the same:

```bash
git checkout v<version>
docker build -f Dockerfile.cli -t repovault-cli:<version> .
```

To start from an image you built from `Dockerfile.app` instead, add
`--build-arg REPOVAULT_IMAGE=<that image>`.

Each program is downloaded from its maker at the version the `ARG` lines in
`Dockerfile.cli` name, and the build stops if a download's SHA-256 doesn't match the one
written there. It has downloads for `linux/amd64` and `linux/arm64`; the Docker suite
builds it for the platform of the computer that runs it.

## Run it with Compose

Point the `app` service at your image in `docker-compose.override.yml`, next to
`docker-compose.yml`. Compose reads both:

```yaml
services:
  app:
    image: repovault-cli:<version>
```

Everything else stays as `docker-compose.yml` sets it: the app runs as user `10001`, with
a read-only filesystem, a temporary `/tmp`, no capabilities and no new privileges, and the
`claude_data` volume is its home folder, `/home/repovault`.

## Sign in

Sign each program in once, inside the running container. Each one keeps its sign-in in the
home folder, which is the `claude_data` volume, so it survives restarts, `docker compose
down` and new versions of the image:

| Program | Sign in with | Kept in |
| --- | --- | --- |
| `claude` | `docker compose exec app claude auth login`, then open the address it prints and paste back the code | `~/.claude/.credentials.json` and `~/.claude.json` |
| `codex` | `docker compose exec app codex login --device-auth`, or pipe an API key to `codex login --with-api-key` | `~/.codex/auth.json` |
| `gh` | `docker compose exec app gh auth login`, and choose to sign in with a browser and a one-time code | `~/.config/gh/hosts.yml` |

A container has no system credential store, so `gh` saves its token in that file. `codex login` without `--device-auth` waits for a browser on port 1455 of the
container, which your browser can't reach.

Settings → AI shows whether RepoVault finds each program and whether it is signed in. Its
refresh button asks again.

### What works on a read-only filesystem

The Docker suite (`docker/cli-image.test.ts`) builds this image and runs each program the
way Compose runs the app, as user `10001` on a read-only filesystem. Each program starts,
answers RepoVault's sign-in question, and finds a sign-in saved by an earlier container on
the same volume. None of the three needs anything writable besides the home folder and `/tmp`.

What doesn't work there:

- **Updating a program from inside the container.** The programs are in `/usr/local/bin`,
  which is read-only, so `claude update` and `claude`'s own automatic updates can't replace
  it. Build the image again instead.
- **A sign-in without the home volume.** Without a volume on `/home/repovault`, the home
  folder is read-only too and no program can save its sign-in. `docker-compose.yml`
  mounts `claude_data` there.

## Sign-ins saved by 1.x

1.x mounted `claude_data` as root's home folder, `/root`, and ran the programs as root.
2.0.0 mounts the same volume at `/home/repovault`, and Compose's one-shot `volume-owner`
service gives its files to user `10001` before the app starts. The programs find their
files by the home folder, not by a fixed path, so **sign-ins saved by 1.x still work**,
with no need to sign in again.

The Docker suite checks this: it signs each program in as root with the volume on
`/root`, runs what `volume-owner` runs, and then finds each one signed in as user `10001`
with the volume on `/home/repovault`. The sign-ins in that test are made by the versions
in `Dockerfile.cli`, not by the versions 1.x installed, and the `claude` one is written as
the file Claude Code keeps, because a real sign-in needs a browser. No test signs in with a
real account.

If you start the image with `docker run` and not Compose, nothing changes the owner of
the old files. Run the `chown` command in
[Upgrading from 1.x](upgrading-to-2.md#without-docker-compose) on the home volume too,
mounted at `/home/repovault`.

The 1.x setting `CLAUDE_OAUTH_CREDENTIALS` does nothing now. Sign `claude` in as above.

## Keeping the versions up to date

The monthly **CLI versions** workflow (`.github/workflows/cli-versions.yml`) runs
`scripts/cli-image/update-versions.mjs`. It reads the latest version of each program and
the SHA-256 of its downloads from its maker, writes them into `Dockerfile.cli`, and opens a
pull request, or updates the one still open. CI runs on it: its Docker job builds the image
and starts each program, and `ci-ok` reports on the pull request. The repository's
Settings → Actions → General must allow GitHub Actions to create pull requests.

To update them by hand, run the same script and build the image:

```bash
node scripts/cli-image/update-versions.mjs Dockerfile.cli
npm run test:docker
```

Dependabot updates the base images of both Dockerfiles, as well as crates, npm packages and
Actions (`.github/dependabot.yml`).
