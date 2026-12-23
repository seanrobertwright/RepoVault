# Releasing RepoVault

The desktop app and the Docker image share one version, the one in `[workspace.package]` of `Cargo.toml`, and are released together: one tag makes a draft of both, and one **Publish** releases both.

- `.github/workflows/release.yml` runs when a version tag is pushed. It builds the installer on Windows and the image for `amd64` and `arm64`. On GitHub's runners each image builds on a runner of its own platform; on a self-hosted runner `arm64` builds under emulation, which takes much longer. The release job then signs the installer's update files and makes a **draft** release in the public releases repo, and the image gets a **candidate** tag, `X.Y.Z-candidate`. Nothing reaches users yet.
- `.github/workflows/publish.yml` is started by hand, on the tag. It gives the candidate image its version tag `X.Y.Z` without building it again, and releases the draft, which makes its update manifest the one installed apps read.

The source stays in this private repo. Installers, update manifests and release notes are in the releases repo that the variable `RELEASES_REPO` names.

## Setting up

Do this once. The workflows stop with a message that names anything missing.

1. **The releases repo.** Create a public repo for the releases, with RepoVault's `LICENSE` in it, and the privacy note, `src/components/about/privacy-note.md`, as `PRIVACY.md`. Set the repository variable `RELEASES_REPO` here to it, as `owner/name`.
2. **Its token.** Create a fine-grained personal access token that can reach only the releases repo, with **Contents: Read and write** and nothing else. It goes in the environments below as `RELEASES_TOKEN`.
3. **The updater key.** Make it with `cargo tauri signer generate -w repovault-updater.key` and a strong password. Keep one copy in the password manager and one offline. Set the repository variable `UPDATER_PUBLIC_KEY` to the public half, the text of `repovault-updater.key.pub`.
4. **The desktop OAuth App.** Set the repository variable `DESKTOP_GITHUB_CLIENT_ID` and the repository secret `DESKTOP_GITHUB_CLIENT_SECRET` to the desktop app's own GitHub OAuth App. They're built into the app, where anyone can read them.
5. **The `release` environment.** Under **Deployment branches and tags**, allow only tags matching `v*`. Give it the secrets `TAURI_SIGNING_PRIVATE_KEY`, the text of `repovault-updater.key`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` and `RELEASES_TOKEN`. Only the release job uses this environment, and only its signing step gets the key.
6. **The `publish` environment.** Allow only tags matching `v*` too, and give it the secret `RELEASES_TOKEN`. It has no required reviewer, because GitHub refuses one on this private repo's environment. Instead Publish stops unless you, the repo's owner, started it, and step 7 keeps anyone else from making a `v*` tag.
7. **Who may tag.** Add a tag ruleset for `v*` that restricts creating, updating and deleting those tags, with only you allowed to bypass it.
8. **The image.** The first release creates the package `ghcr.io/seanrobertwright/repovault`, private like this repo. Decide whether to make it public in the package's settings: Docker users can't pull a private one without signing in to the registry.

No workflow asks GitHub for an identity token, and none runs on pull requests.

### Where it runs

Each job runs on GitHub's hosted runner unless a repository variable names a self-hosted runner's label. Linux jobs use `RELEASE_RUNNER`, else `LINUX_RUNNER` as CI does; Windows jobs use `WINDOWS_RUNNER`. With them set, the release job signs on a self-hosted Linux runner, so the updater key's secret reaches that machine for that one step, and the installer tests run in the self-hosted Windows runner's account.

Give `RELEASE_RUNNER` a label that no CI or pull request job uses, on runners that take one job each in a fresh container. Every self-hosted Linux runner can reach the Docker host, and through it any container on it, so the CI runners should be single-use too: then nothing that a pull request's packages leave behind outlasts its own job. A self-hosted Linux runner needs Docker, `skopeo` and `jq`, and builds the `arm64` image under QEMU emulation.

## Making a release

1. In a pull request, set the new version `X.Y.Z` in `Cargo.toml`, run `cargo check` so that `Cargo.lock` follows, set it in npm with `npm version X.Y.Z --no-git-tag-version`, and give the image in `docker-compose.yml` and in `Dockerfile.cli` the same version. Merge it.
2. Wait for `ci-ok` to pass on that commit of `master`.
3. Tag the commit and push the tag:

   ```bash
   git tag vX.Y.Z <commit>
   git push origin vX.Y.Z
   ```

4. The release workflow first checks the tag. It stops, before building anything, unless the tag is `vX.Y.Z` for the version in the Cargo workspace at that commit, the commit is on `master`, and its newest `ci-ok` passed.
5. When it finishes, the releases repo has a draft named `RepoVault X.Y.Z`, with:
   - the installer, `RepoVault_X.Y.Z_x64-setup.exe`. Neither it, the app nor the uninstaller has a Windows code signature, and the workflow checks the installer and the app.
   - its signature, `RepoVault_X.Y.Z_x64-setup.exe.sig`, made with the updater key. If signing fails, or the signature doesn't verify with the public key, the release fails and there is no draft.
   - the update manifest, `latest.json`.
   - notes that list the pull requests merged since the last release, oldest first.
6. Edit the notes in the draft. Publish copies them into the update manifest, so the app shows them as they are when you publish.

Running the workflow again for the same tag replaces its draft, never a published release.

## Release tests

The release workflow runs them for every tag, next to the build of the draft, on the runners that [Where it runs](#where-it-runs) describes:

- **Installer**, on Windows: a clean machine on GitHub's runner, or the self-hosted runner's own account, which a step first clears of anything an earlier, stopped check left. It installs the previous release, makes data, updates to the draft's installer, and checks that the data and the master key are unchanged and that every migration is applied. Then a default uninstall keeps both, a new install finds them, and an uninstall with the box ticked deletes both. The previous release is the highest version below this one that the releases repo published with an installer. The first release has none, so it updates from an installer of the same build with the version `0.0.1`, which the desktop job makes for this.
- **Docker.** It starts the candidate image on an empty volume, and on a volume that the previous release's image used and that has the same data. Each time it waits for `/healthz`, then checks the data, the migrations and the master key. The previous release is the image's highest `X.Y.Z` tag below this one. The Node version (`1.x`) published no image, so `2.0.0` has none, and the candidate makes that volume itself. Every release also starts the candidate under Compose on a volume as `1.1.0` leaves it, with root-owned files and a database that Prisma migrated.
- **Playwright**, both suites, as the nightly run has them, and the **contract suite**, as CI runs it.

The installer check is `scripts/installer/check.ps1`, and CI's Windows job also runs it, with two builds of its own, when the files it covers change. The Docker checks are `docker/release.test.ts` and `docker/upgrade.test.ts`, which `npm run test:docker` runs.

When the workflow starts, it sets the commit status `release-tests/vX.Y.Z` to pending. Its last job sets it to `success` only when all of these passed, and to `failure` when one failed, was cancelled or didn't run, naming it. The status links to the run. To try again after a fix that needs no new commit, such as a flaky test, re-run the failed jobs of the release workflow.

### The live check

The release tests stand in for GitHub and the AI services. Before you publish, run the live check on the tagged commit, which uses the real ones with your own token and keys:

```bash
LIVE_GITHUB_TOKEN="$(gh auth token)" ANTHROPIC_API_KEY=... npm run check:live
```

It imports, reads and syncs a public repo, asks each AI provider you have a key for, and any you list in `LIVE_AI_PROVIDERS`, for a short answer with its default model, and classifies the repo's commits with Claude. CI never runs it. [contract/live/README.md](../contract/live/README.md) lists its settings.

## Publishing

Publish refuses unless all of these hold:

- You, the repo's owner, started it, or re-ran it.
- It runs on the tag `vX.Y.Z`, not on a branch or a trial tag.
- The release tests of this tag passed: the tagged commit's newest status named `release-tests/vX.Y.Z` is `success`. See [Release tests](#release-tests). A trial of the same commit sets its own status, which doesn't count.
- `PRIVACY.md` in the releases repo is the privacy note the app shows, `src/components/about/privacy-note.md`. A pull request that changes the note doesn't change the copy, so copy it there before you publish.
- You ticked every item of the checklist, which you check by hand with the draft's installer:
  - `signed-in-with-github`: you signed in with GitHub in the installed app.
  - `chatted-with-each-ai-provider`: you had one Scout chat with each AI provider.
  - `updated-and-restarted`: **Update and restart** moved the last release to this one.
  - `saw-a-notification`: a long sync, scan or classification gave a Windows notification.
  - `checked-the-installer`: the installer and uninstaller look right.

```bash
gh workflow run publish.yml --ref vX.Y.Z \
  -f signed-in-with-github=true -f chatted-with-each-ai-provider=true \
  -f updated-and-restarted=true -f saw-a-notification=true -f checked-the-installer=true
```

Publish:

1. checks the above, and that the release is still a draft.
2. writes the update manifest again with the notes as you edited them, after checking the installer's signature again.
3. gives the candidate image its version tag, `ghcr.io/seanrobertwright/repovault:X.Y.Z`, and checks that both tags name the same image. There is never a `latest` tag.
4. releases the draft and marks it as the latest release. Installed apps find it at their next check.

## Trial releases

A trial goes from tag to draft exactly as a release does, and is never published. Its tag is `vX.Y.Z-trial.N`, where `X.Y.Z` is the version already in the Cargo workspace on `master`. For example, while `master` is at `2.0.0`:

```bash
git tag v2.0.0-trial.1 <commit on master>
git push origin v2.0.0-trial.1
```

Its draft is named `RepoVault 2.0.0 (trial 1)` and marked as a pre-release, and its image is `ghcr.io/seanrobertwright/repovault:2.0.0-trial.1-candidate`. Publish refuses a trial tag. Afterwards, delete the draft, the tag and the image:

```bash
gh release delete v2.0.0-trial.1 --repo "$RELEASES_REPO" --yes
git push origin :refs/tags/v2.0.0-trial.1
```

Delete the image version in the package's settings on GitHub.

## Stopping a bad release

Installed apps read the manifest of the release the releases repo marks as latest. To stop a bad version from spreading, point that back at the last good release, then publish a fix with a higher version. An app never moves to a lower version, so the apps already on the bad one wait for the fix.

```bash
BAD=vX.Y.Z
GOOD=vX.Y.W
gh release edit "$GOOD" --repo "$RELEASES_REPO" --latest
gh release edit "$BAD" --repo "$RELEASES_REPO" --prerelease
```

A pre-release can't be the latest, so the second command keeps it from becoming latest again. Add a warning at the top of the bad release's notes. Leave its image tag: Docker users move to a version only when they change their Compose file, so tell them in the notes which version to stay on.

Then fix the problem, and release `X.Y.Z+1` or later as usual. If the bad version changed the database, the notes of the fix say how to restore a backup, below.

## Restoring a backup

Before a version changes the database, it saves a copy in `backups` in the data folder, named `repovault-<UTC time>-before-upgrade.db`, and keeps the last three. A version refuses a database that a newer version has used, so to go back to an older version you put back the backup that was taken before the upgrade. Changes made since are lost.

The database is `dev.db`. Move it aside together with `dev.db-wal` and `dev.db-shm`, if they're there, because SQLite would otherwise apply them to the restored file.

### Desktop

1. Quit RepoVault.
2. The installer refuses to replace a newer version. Uninstall RepoVault without ticking the box that deletes your data, then run the installer of the version you're going back to, from the releases repo. Don't open it yet.
3. Put the backup in place. The data folder is `%LOCALAPPDATA%\com.repovault.desktop`, unless `REPOVAULT_DATA_DIR` names another.

   ```powershell
   $data = "$env:LOCALAPPDATA\com.repovault.desktop"
   Get-ChildItem "$data\backups"
   New-Item -ItemType Directory -Force "$data\replaced"
   Move-Item "$data\dev.db*" "$data\replaced\"
   Copy-Item "$data\backups\repovault-<UTC time>-before-upgrade.db" "$data\dev.db"
   ```

4. Open RepoVault. The master key in Windows Credential Manager is unchanged, so stored credentials still open.

### Docker

The volume is `repovault_db_data` when the Compose project is called `repovault`; `docker volume ls` shows yours.

```bash
docker compose stop app
docker run --rm --volume repovault_db_data:/app/data debian:trixie-slim ls /app/data/backups
docker run --rm --user 10001:10001 --volume repovault_db_data:/app/data debian:trixie-slim sh -c \
  'mkdir -p /app/data/replaced && mv /app/data/dev.db* /app/data/replaced/ \
   && cp /app/data/backups/repovault-<UTC time>-before-upgrade.db /app/data/dev.db'
```

Set the image in `docker-compose.yml` back to the version you're going back to, and run `docker compose up -d`. The master key is in the same volume, or in `REPOVAULT_MASTER_KEY`, and is unchanged.

## Replacing a leaked updater key

Each installed app trusts only the updater key it was built with. Someone with a leaked key can sign an update, but apps only get updates through the manifest in the releases repo, so first make sure that nobody else can change it: replace `RELEASES_TOKEN` in both environments, and look for releases and assets you didn't make.

Then move the apps to a new key with one bridging release, which is built with the new public key and signed with the old private key:

1. Make a new key with `cargo tauri signer generate -w repovault-updater-new.key` and a new password. Store it as you did the first.
2. Set the repository variable `UPDATER_TRUSTED_KEY` to the old public key, the current value of `UPDATER_PUBLIC_KEY`. Then set `UPDATER_PUBLIC_KEY` to the new public key. Leave `TAURI_SIGNING_PRIVATE_KEY` as the old key for now.
3. Release and publish the next version as usual. The release checks its signature against `UPDATER_TRUSTED_KEY`, so installed apps accept it, and from then on they trust only the new key.
4. After Publish, replace `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` in the `release` environment with the new key, and delete `UPDATER_TRUSTED_KEY`. Destroy every copy of the old private key.

An app that skips the bridging release refuses later updates, with a message that the signature isn't valid. Say in the next releases' notes that it needs the installer from the releases repo, once; uninstalling with the default choice keeps its data.

If the old private key is lost rather than leaked, there can be no bridging release. Set `UPDATER_PUBLIC_KEY` and `TAURI_SIGNING_PRIVATE_KEY` to the new key, and every user installs the next version by hand.
