# GitHub URL Audit

Hardcoded `github.com` URLs in `src/` that are **not** intentional "Open in GitHub" links.

Audit date: 2026-04-02

## Clickable Links

These resolve to clickable `<a>` tags or navigation targets in the UI.

| File | Line | Type | Detail |
|------|------|------|--------|
| `src/components/github-viewer/ReadmeViewer.tsx` | 156 | URL resolution | Relative markdown links in READMEs get resolved to absolute GitHub URLs, rendered as clickable `<a>` tags |
| `src/lib/notification-url-resolver.ts` | 29 | Navigation target | Returns `{ href, isInternal: false }` for issue notifications — becomes a clickable link wherever notifications render |

## Not Clickable

### Clone URLs (copy-to-clipboard fields)

| File | Line | Code |
|------|------|------|
| `src/components/repos/clone-dropdown.tsx` | 16 | `` `https://github.com/${owner}/${repoName}.git` `` |
| `src/components/repos/clone-dropdown.tsx` | 17 | `` `git@github.com:${owner}/${repoName}.git` `` |
| `src/components/github-viewer/GitHubViewerPane.tsx` | 568 | `` cloneUrl \|\| `https://github.com/${owner}/${name}.git` `` |
| `src/components/github-viewer/GitHubViewerPane.tsx` | 569 | `` sshUrl \|\| `git@github.com:${owner}/${name}.git` `` |

### Data URLs (passed to APIs or internal functions, not rendered as links)

| File | Line | Detail |
|------|------|--------|
| `src/components/security/new-report-dialog.tsx` | 128 | `selectedRepo.url` passed to API for security scan |
| `src/components/user-vault/user-profile-panel.tsx` | 111 | `repoData.url` passed to `onViewerOpen()` — opens internal viewer, not GitHub |

### Placeholder

| File | Line | Code |
|------|------|------|
| `src/components/security/new-report-dialog.tsx` | 243 | `placeholder="https://github.com/owner/repo"` |

## Excluded (26 instances, 14 files)

All intentional "Open in GitHub" links (external `<a>` tags, buttons, error-state fallbacks) were excluded, including:

- `FileContentPanel.tsx:40` — initially miscategorized as a data URL, but actually used as `<a href>` in 3 fallback locations (error state, truncated file, binary file)
- 25 other instances across `github-viewer/` components (`ActionsTab`, `AgentsTab`, `CommitsTab`, `FileTreeBrowser`, `GitHubViewerPane`, `IssuesTab`, `ProjectsTab`, `PullRequestsTab`, `SecurityTab`, `WikiTab`), `user-profile-panel.tsx:132`, etc.
