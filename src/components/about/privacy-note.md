RepoVault runs on your own computer or server. It sends nothing to its author: no analytics, no crash reports, and there is no RepoVault account.

This note says what RepoVault keeps, what leaves your machine, and when.

## What stays with you

- **Your database.** It holds your saved repos, notes, tags, collections, projects, Scout chats and security reports. It also holds copies of what RepoVault reads from GitHub, including from private repos.
- **Backups of that database.** The Docker version makes one each time it starts.
- **Logs.** The server prints them where you started it. With Docker, `docker compose logs` shows them.
- **Your credentials.** API keys for AI are encrypted in the database. Your GitHub token is in the database too, and isn't encrypted yet. Anyone who can read the database or a backup can use it, so keep both safe.
- **Your theme and glow settings.** Your browser remembers them for RepoVault's address.

If you use RepoVault on someone else's server, "your machine" in this note means that server. The person who runs it can read everything above.

## What leaves, and when

### GitHub

RepoVault talks to GitHub when you sign in and while you use it. It reads your repos, issues, pull requests and notifications, and sends the changes you make. While RepoVault is open in your browser, it checks for notifications about every minute. The dashboard imports your repos again when the sync interval in Settings has passed.

A security scan downloads the repo to your machine, checks it there and deletes the copy. If you scan a repo on GitLab or Bitbucket, the download comes from there.

### Your AI provider

Apart from the commit graph, described below, AI is off until you choose a provider in Settings. RepoVault then sends that provider what it needs for each answer, and **that can include private code**:

- **Scout** sends the messages in that chat, how many repos you saved, their most common languages and tags, and which suggestions you liked or disliked. It also sends what it finds while it answers: web search results, and details of repos on GitHub. It looks those up with your GitHub token, so they can include the name, description and topics of a private repo.
- **Trending** sends the names, descriptions, languages and tags of all your saved repos, private ones included. This happens when you open the page.
- **Pull requests** send the title, description and list of changed files for a summary, the changed code and its file name for a review, and the number and latest commit ID for a suggested commit message.
- **Issues** send the title, text and labels when you ask for a triage.
- **Failed Actions runs** send the workflow's name and the end of the log when you ask for an analysis.

The providers are Anthropic, OpenAI, OpenRouter, Google (Gemini) and GitHub Models, which Microsoft hosts. You can also give the address of another service. With **Local AI**, everything goes to the address you set, which is your own machine unless you change it.

**The commit graph uses Claude, whichever provider you choose, and even if you choose none.** After it loads new commits, RepoVault labels them with the Claude program if the AI agent is running and signed in to Claude. Anthropic then gets the first line of each commit message, with the names of the changed files and how many lines changed. To stop this, set the daily AI spend cap in Settings to 0.

The Claude, Codex and Gemini programs come from those companies. They can send usage data under their own settings. What a provider keeps depends on its own terms.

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

Building or developing RepoVault downloads its parts from npm, Docker Hub and similar services. Next.js, one of the tools it uses, also reports anonymous usage to its maker then. Set `NEXT_TELEMETRY_DISABLED=1` to stop that. The finished app doesn't do this.

## How to remove your data

- **Some of it:** delete collections, projects, tags and chats in RepoVault. A saved repo can't be deleted on its own yet.
- **Everything, with Docker:** run `docker compose down -v`. It deletes the database, its backups and the sign-ins of the AI programs.
- **Everything, without Docker:** stop RepoVault, then delete the database file that `DATABASE_URL` names, which is `dev.db` unless you changed it, and the files next to it whose names start the same way.
- **In your browser:** clear the site data for RepoVault's address.

Delete any copies you made as well. None of this deletes what an AI provider, Langfuse or GitHub already has. Ask them, or use their settings.

## How to take back access to GitHub

1. Open [Authorized OAuth Apps](https://github.com/settings/applications) in your GitHub settings.
2. Choose the app you sign in to RepoVault with, then **Revoke access**.

The token RepoVault has stops working at once. Signing out of RepoVault doesn't do this.
