RepoVault runs on your own computer or server. It sends nothing to its author: no analytics, no crash reports, and there is no RepoVault account.

This note says what RepoVault keeps, what leaves your machine, and when.

## What stays with you

- **Your database.** It holds your saved repos, notes, tags, collections, projects, Scout chats and security reports. It also holds copies of what RepoVault reads from GitHub, including from private repos.
- **Backups of that database.** Before a new version of RepoVault changes the database, it saves a copy in the `backups` folder next to it, and keeps the last three.
- **Logs.** The server prints them where you started it. With Docker, `docker compose logs` shows them.
- **Your credentials.** Your GitHub token, your AI keys and the Langfuse secret key are encrypted in the database with a master key. The Windows app keeps that key in Windows Credential Manager. The web version keeps it in the file `master-key` next to the database, unless its settings give it one. Anyone who has both the database and the master key can use your credentials, so keep both safe. Backups of a database from before version 2.0.0, including the one that 2.0.0 makes before it upgrades the database, hold your GitHub token unencrypted.
- **Your theme and glow settings.** Your browser remembers them for RepoVault's address.
- **Windows notifications.** When long work ends in the Windows app, its notification names the repo and how the work ended. Windows keeps it in its notification list until you clear it.

If you use RepoVault on someone else's server, "your machine" in this note means that server. The person who runs it can read everything above.

## What leaves, and when

### GitHub

RepoVault talks to GitHub when you sign in and while you use it. It reads your repos, issues, pull requests and notifications, and sends the changes you make. While RepoVault is open in your browser, it checks for notifications about every minute. The dashboard imports your repos again when the sync interval in Settings has passed.

A security scan downloads the repo from GitHub to your machine, checks it there and deletes the copy.

### Your AI provider

Apart from the commit graph, described below, AI is off until you choose a provider in Settings. RepoVault then sends that provider what it needs for each answer, and **that can include private code**:

- **Scout** sends the messages in that chat, how many repos you saved, their most common languages and tags, and which suggestions you liked or disliked. It also sends what it finds while it answers: web search results, and details of repos on GitHub. It looks those up with your GitHub token, so they can include the name, description and topics of a private repo.
- **Trending** sends the names, descriptions, languages and tags of all your saved repos, private ones included. This happens when you open the page.
- **Pull requests** send the title, description and list of changed files for a summary, the changed code and its file name for a review, and the number and latest commit ID for a suggested commit message.
- **Issues** send the title, text and labels when you ask for a triage.
- **Failed Actions runs** send the workflow's name and the end of the log when you ask for an analysis.

The providers are Anthropic, OpenAI, OpenRouter, Google (Gemini) and GitHub Models, which Microsoft hosts. The Windows app can also use Antigravity, which Google runs, for Scout. You can also give the address of another service. With **Local AI**, everything goes to the address you set, which is your own machine unless you change it.

**The commit graph uses Claude, whichever provider you choose, and even if you choose none.** After a sync brings new commits, RepoVault asks Claude to label them. It uses the `claude` program if it is installed and signed in, and otherwise an Anthropic API key: yours, if Anthropic is your provider, or one set for everyone. Anthropic then gets the message of each commit, with the names of the changed files and how many lines changed. With neither, nothing is sent, and the commits stay unlabelled. To stop this, set the daily AI spend cap in Settings to 0.

The `claude`, `codex` and `gh` programs come from Anthropic, OpenAI and GitHub, and `agy` (Antigravity) comes from Google. They can send usage data under their own settings. What a provider keeps depends on its own terms.

### Pictures from other websites

READMEs, issues, pull requests and wikis can show pictures from any website. Your browser loads them from there, as it does on any web page. The website then sees your IP address and the address of your RepoVault, but not which page you were on. Profile pictures come from GitHub.

### Web search

Scout can search the web through SearXNG, a separate search program. Docker starts one for you. Otherwise Scout uses one only if you run it. Scout sends it the search words, and it passes them on to the websites it is set up to search, such as GitHub.

### Langfuse

Langfuse records AI requests so that you can inspect them. RepoVault uses it only if you set its address and both of its keys, and sends the records only to that address. Langfuse then receives what is sent to the AI and the replies, which can include private code, with the model, the token counts and the estimated cost. It doesn't receive your AI keys, your GitHub token or your session cookie.

### Updates

The web version doesn't check for updates.

The Windows app checks for a new version shortly after it starts and once a day, and whenever you choose **Check now** on the About page. To stop it checking by itself, turn that off on the About page. Each check downloads a small file from the update server, which RepoVault's release settings name. That server sees your IP address and when you checked. Nothing else about you or your data is sent.

Nothing else downloads until you choose **Update and restart**. The app then downloads the new version from the same place, checks that it was signed by RepoVault, and installs it.

### Building RepoVault yourself

Building or developing RepoVault downloads its parts from npm, crates.io, Docker Hub and similar services.

## How to remove your data

- **Some of it:** delete collections, projects, tags and chats in RepoVault. A saved repo can't be deleted on its own yet.
- **Everything, with Docker:** run `docker compose down -v`. It deletes the database, its backups and the sign-ins of the AI programs.
- **Everything, in the Windows app:** uninstall it, and tick the box that deletes your data. That deletes the data folder, with the database and its backups, and the master key. A folder that `REPOVAULT_DATA_DIR` names is kept, so delete it yourself.
- **Everything, on a server without Docker:** stop RepoVault, then delete its data folder, which holds the database, its backups and the master key.
- **In your browser:** clear the site data for RepoVault's address.

Delete any copies you made as well. None of this deletes what an AI provider, Langfuse or GitHub already has. Ask them, or use their settings.

## How to take back access to GitHub

1. Open [Authorized OAuth Apps](https://github.com/settings/applications) in your GitHub settings.
2. Choose the app you sign in to RepoVault with, then **Revoke access**.

The token RepoVault has stops working at once. Signing out of RepoVault doesn't do this.
