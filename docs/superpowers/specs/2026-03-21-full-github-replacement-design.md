# RepoVault: Full GitHub Replacement — Design Spec

**Date:** 2026-03-21
**Goal:** Make RepoVault a complete GitHub replacement so the user never needs to visit github.com again.
**Approach:** Incremental phases (Approach A), ordered by workflow priority. Each phase delivers a complete, usable capability.

---

## Architecture & Patterns

### Existing Patterns (Retained)
- Next.js App Router with `/api/github/{resource}` convention
- ETag caching on GitHub API responses
- React Query hooks for data fetching/mutation
- Optimistic mutations with error revert
- Cyberpunk/synthwave dark neon UI theme

### New Additions
- **Monaco Editor** — `@monaco-editor/react` for code editing, lazy-loaded
- **GraphQL support** — lightweight helper for GitHub Discussions API (GraphQL-only)
- **Notification polling** — 30s interval for unread count, full fetch on demand
- **AI prioritization** — server-side ranking of notifications before delivery
- **tweetnacl** — for encrypting secrets before sending to GitHub API
- **Viewer-first navigation** — all internal links route within RepoVault, not to github.com. "Open on GitHub" remains as an intentional convenience escape hatch only.

### Key Principle
Clicking issues, PRs, commits, discussions, releases, users, etc. in any RepoVault view navigates internally. External GitHub links only appear as explicit "Open on GitHub" convenience buttons.

---

## Phase 1: PR Workflow

**Goal:** Create PRs, review with inline comments, approve/request changes, close/reopen — the core developer workflow.

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| POST | `/api/github/pulls/create` | Create PR (head, base, title, body, draft) |
| POST | `/api/github/pulls/[number]/reviews` | Submit review (approve/request changes/comment) |
| POST | `/api/github/pulls/[number]/reviews/[reviewId]/comments` | Inline review comment (path, line, body) |
| POST | `/api/github/pulls/[number]/reviews/[reviewId]/submit` | Submit pending review batch |
| PATCH | `/api/github/pulls/[number]/state` | Close/reopen PR |
| POST | `/api/github/pulls/[number]/comments/reply` | Reply to review thread |
| PUT | `/api/github/pulls/[number]/comments/[commentId]/resolve` | Resolve/unresolve thread |

### New Pages & Components
- **`/{owner}/{repo}/pulls/new`** — Create PR form: branch selectors, title, body with markdown preview, draft toggle, reviewer/assignee/label selectors
- **`pr-review-panel.tsx`** — Review submission UI: radio (approve/request changes/comment), summary text, submit button
- **Enhanced `pr-diff-viewer.tsx`** — Click line number gutter to open inline comment form, show existing review threads inline below relevant diff lines, "Apply suggestion" button that creates a commit
- **`review-thread.tsx`** — Threaded conversation on a specific line with resolve/unresolve toggle
- **`pr-timeline.tsx`** — Unified timeline showing commits, reviews, comments, and state changes chronologically

### Changes to Existing
- `PullRequestsTab.tsx` — "+ New PR" routes to `/{owner}/{repo}/pulls/new` instead of GitHub
- `pulls/[number]/page.tsx` — Add close/reopen button, wire review panel, show full timeline
- PR list items link internally instead of to `html_url`

---

## Phase 2: Notifications

**Goal:** Real-time notification center with AI-powered prioritization. Never check GitHub for what needs attention.

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/api/github/notifications` | List notifications with filters, pagination |
| PATCH | `/api/github/notifications/[threadId]/read` | Mark single as read |
| PUT | `/api/github/notifications/read-all` | Mark all as read |
| GET | `/api/github/notifications/unread-count` | Lightweight count for badge polling |
| POST | `/api/ai/notifications/prioritize` | AI ranks notifications by importance |

### New Components
- **`notification-bell.tsx`** — Header icon with unread count badge, polls every 30s
- **`notification-dropdown.tsx`** — Grouped by repo: type icon, title, reason (review requested, mentioned, assigned, CI failed), relative time. Click navigates within RepoVault
- **`/notifications` page** — Full view with filters (unread/all, type, repo), bulk mark-as-read, AI priority sorting toggle
- **`ai-priority-badge.tsx`** — Priority indicator with tooltip

### AI Prioritization Logic
- **Urgent:** Review requested on your own repo, CI failure on your PR
- **High:** Mentioned, assigned, or your authored PR needs attention
- **Normal:** Activity on watched repos, new issues on your repos
- **Low:** Stars, forks, general activity

### Integration
- `NotificationBell` added to header bar next to AI status indicator
- Notification items resolve GitHub URLs to internal RepoVault routes
- Watch/unwatch repos from repo viewer

---

## Phase 3: Code Editing

**Goal:** Monaco editor for in-browser file editing, commit creation, and branch management.

### New Dependencies
- `@monaco-editor/react`

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| PUT | `/api/github/repos/[owner]/[repo]/contents/[...path]` | Create or update file |
| DELETE | `/api/github/repos/[owner]/[repo]/contents/[...path]` | Delete file |
| POST | `/api/github/repos/[owner]/[repo]/branches` | Create branch |
| DELETE | `/api/github/repos/[owner]/[repo]/branches/[branch]` | Delete branch |
| GET | `/api/github/repos/[owner]/[repo]/branches/[branch]` | Branch details |
| GET | `/api/github/repos/[owner]/[repo]/git/refs` | List refs for branch selector |

### New Components
- **`code-editor.tsx`** — Monaco editor wrapper: language detection from extension, cyberpunk dark theme with neon syntax colors, dirty state tracking
- **`commit-dialog.tsx`** — Modal: commit message, branch selector (current or create new), option to create PR after committing to new branch
- **`branch-selector.tsx`** — Dropdown: branches with default/protected badges, search/filter, "Create branch" at bottom. Reused across file browser, editor, PR creation
- **`create-file-dialog.tsx`** — New file name/path input, opens Monaco editor
- **Enhanced `blob/[[...path]]/page.tsx`** — "Edit" pencil button swaps read-only view for Monaco editor (write-access repos only)
- **Enhanced `FileTreeBrowser.tsx`** — "New file" button, "Delete" on files, branch switcher in header

### Editor Features
- Auto-detect language from file extension
- Diff view toggle (changes vs original before committing)
- `Ctrl+S` triggers commit dialog
- Unsaved changes warning on navigation

---

## Phase 4: Actions Completion

**Goal:** Full CI/CD management — re-run, cancel, and secrets/variables CRUD.

### New Dependencies
- `tweetnacl` — for encrypting secrets with repo public key

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| POST | `/api/github/actions/runs/[runId]/rerun` | Re-run entire workflow |
| POST | `/api/github/actions/runs/[runId]/rerun-failed` | Re-run failed jobs only |
| POST | `/api/github/actions/runs/[runId]/cancel` | Cancel in-progress run |
| PUT | `/api/github/actions/secrets/[name]` | Create/update secret |
| DELETE | `/api/github/actions/secrets/[name]` | Delete secret |
| POST | `/api/github/actions/variables` | Create variable |
| PATCH | `/api/github/actions/variables/[name]` | Update variable |
| DELETE | `/api/github/actions/variables/[name]` | Delete variable |
| GET | `/api/github/actions/secrets/public-key` | Get repo public key for encryption |

### Changes to Existing
- `run-detail.tsx` — Add "Re-run all jobs", "Re-run failed jobs", "Cancel run" buttons with contextual visibility
- `secrets-manager.tsx` — Add create form, edit (replace value), delete with confirmation
- `variables-manager.tsx` — Add create form, inline edit, delete with confirmation
- `environments-list.tsx` — Expand to show environment-scoped secrets/variables with same CRUD

---

## Phase 5: Repo Management

**Goal:** Full repository lifecycle — create, settings, collaborators, branch protection, webhooks, danger zone.

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| POST | `/api/github/repos/create` | Create repo |
| DELETE | `/api/github/repos/[owner]/[repo]` | Delete repo |
| PATCH | `/api/github/repos/[owner]/[repo]` | Update settings |
| GET | `/api/github/repos/[owner]/[repo]/collaborators` | List collaborators |
| PUT | `/api/github/repos/[owner]/[repo]/collaborators/[username]` | Add/update collaborator |
| DELETE | `/api/github/repos/[owner]/[repo]/collaborators/[username]` | Remove collaborator |
| GET | `/api/github/repos/[owner]/[repo]/branches/[branch]/protection` | Get branch protection |
| PUT | `/api/github/repos/[owner]/[repo]/branches/[branch]/protection` | Set branch protection |
| DELETE | `/api/github/repos/[owner]/[repo]/branches/[branch]/protection` | Remove branch protection |
| POST | `/api/github/repos/[owner]/[repo]/transfer` | Transfer repo |
| PUT | `/api/github/repos/[owner]/[repo]/archive` | Archive/unarchive |
| GET | `/api/github/repos/[owner]/[repo]/deploy-keys` | List deploy keys |
| POST | `/api/github/repos/[owner]/[repo]/deploy-keys` | Add deploy key |
| DELETE | `/api/github/repos/[owner]/[repo]/deploy-keys/[keyId]` | Remove deploy key |
| GET | `/api/github/repos/[owner]/[repo]/hooks` | List webhooks |
| POST | `/api/github/repos/[owner]/[repo]/hooks` | Create webhook |
| PATCH | `/api/github/repos/[owner]/[repo]/hooks/[hookId]` | Update webhook |
| DELETE | `/api/github/repos/[owner]/[repo]/hooks/[hookId]` | Delete webhook |

### New Pages
- **`/new`** — Create repo: name, description, visibility, .gitignore template, license, README init
- **`/{owner}/{repo}/settings`** — Tabbed settings page:
  - **General** — name, description, homepage, topics, visibility, feature toggles
  - **Collaborators** — user list with permissions, invite form, remove with confirmation
  - **Branches** — protection rules editor: required reviewers, dismiss stale reviews, required status checks, enforce admins, linear history, force push, deletions
  - **Deploy Keys** — list with read/write badges, add/delete
  - **Webhooks** — list, create/edit with event checkboxes, recent deliveries
  - **Danger Zone** — archive, transfer, delete (type-repo-name confirmation)

### Changes to Existing
- `ManagementTab.tsx` — Links become internal `<Link>` to settings tabs
- Sidebar — "New repository" button
- Dashboard — "New repository" card/button

---

## Phase 6: Releases

**Goal:** Full release management with asset uploads and auto-generated notes.

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/api/github/repos/[owner]/[repo]/releases` | List releases |
| GET | `/api/github/repos/[owner]/[repo]/releases/[id]` | Get release detail |
| POST | `/api/github/repos/[owner]/[repo]/releases` | Create release |
| PATCH | `/api/github/repos/[owner]/[repo]/releases/[id]` | Update release |
| DELETE | `/api/github/repos/[owner]/[repo]/releases/[id]` | Delete release |
| POST | `/api/github/repos/[owner]/[repo]/releases/[id]/assets` | Upload asset |
| DELETE | `/api/github/repos/[owner]/[repo]/releases/assets/[assetId]` | Delete asset |
| POST | `/api/github/repos/[owner]/[repo]/releases/generate-notes` | Auto-generate notes |

### New Pages & Components
- **`/{owner}/{repo}/releases`** — List: tag, title, author, date, badges, asset count, body preview
- **`/{owner}/{repo}/releases/[id]`** — Detail: full markdown body, asset downloads, edit/delete
- **`/{owner}/{repo}/releases/new`** — Create: tag selector, target branch, title, markdown body with preview, draft/prerelease toggles, "Generate notes" button, drag-and-drop asset upload
- **`releases-tab.tsx`** — New tab in GitHubViewerPane (8th tab)
- **`asset-upload.tsx`** — Drag-and-drop with progress bars

---

## Phase 7: Gists

**Goal:** Full gist management — create, edit, view, star, fork, comment.

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/api/github/gists` | List user's gists |
| GET | `/api/github/gists/starred` | List starred gists |
| GET | `/api/github/gists/[id]` | Get gist detail |
| POST | `/api/github/gists` | Create gist |
| PATCH | `/api/github/gists/[id]` | Update gist |
| DELETE | `/api/github/gists/[id]` | Delete gist |
| PUT | `/api/github/gists/[id]/star` | Star gist |
| DELETE | `/api/github/gists/[id]/star` | Unstar gist |
| POST | `/api/github/gists/[id]/forks` | Fork gist |
| GET | `/api/github/gists/[id]/comments` | List comments |
| POST | `/api/github/gists/[id]/comments` | Add comment |

### New Pages & Components
- **`/gists`** — List with tabs: My Gists, Starred. Cards show description, file names, language badges, dates, public/secret badge
- **`/gists/new`** — Create: description, public/secret, multiple file editors (filename + Monaco), "Add file" button
- **`/gists/[id]`** — Detail: files with syntax highlighting, raw/download, edit mode, comments section, fork/star
- **`gist-card.tsx`** — Compact card with file preview snippets

### Integration
- "Gists" in sidebar navigation
- Command palette includes gist search

---

## Phase 8: Wiki

**Goal:** Full wiki viewer and editor. Uses Git Data API since GitHub has no first-class wiki REST API.

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/api/github/repos/[owner]/[repo]/wiki/pages` | List pages (tree from wiki repo) |
| GET | `/api/github/repos/[owner]/[repo]/wiki/pages/[slug]` | Get page content |
| PUT | `/api/github/repos/[owner]/[repo]/wiki/pages/[slug]` | Create/update page |
| DELETE | `/api/github/repos/[owner]/[repo]/wiki/pages/[slug]` | Delete page |
| GET | `/api/github/repos/[owner]/[repo]/wiki/sidebar` | Get _Sidebar.md |
| GET | `/api/github/repos/[owner]/[repo]/wiki/footer` | Get _Footer.md |

### New Pages & Components
- **`/{owner}/{repo}/wiki`** — Wiki home: renders Home.md, sidebar page list, "New Page" button
- **`/{owner}/{repo}/wiki/[slug]`** — Page view: rendered markdown, edit button, breadcrumb
- **`wiki-editor.tsx`** — Markdown editor with preview, title/slug input
- **`wiki-sidebar.tsx`** — Page list navigation, respects custom _Sidebar.md, search/filter
- **`wiki-tab.tsx`** — New tab in GitHubViewerPane (9th tab)

### Technical Note
Wiki repos accessed via Git Data API (trees, blobs, commits on `{repo}.wiki.git`). Graceful fallback when wiki is not enabled.

---

## Phase 9: Discussions

**Goal:** Full discussions support. Uses GitHub GraphQL API (Discussions are GraphQL-only).

### New Dependencies
- GraphQL query helper (lightweight, complements existing REST patterns)

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/api/github/repos/[owner]/[repo]/discussions` | List with category/answered filters |
| GET | `/api/github/repos/[owner]/[repo]/discussions/[number]` | Detail with comments |
| POST | `/api/github/repos/[owner]/[repo]/discussions` | Create discussion |
| PATCH | `/api/github/repos/[owner]/[repo]/discussions/[number]` | Update discussion |
| DELETE | `/api/github/repos/[owner]/[repo]/discussions/[number]` | Delete discussion |
| POST | `/api/github/repos/[owner]/[repo]/discussions/[number]/comments` | Add comment |
| POST | `/api/github/repos/[owner]/[repo]/discussions/[number]/comments/[id]/replies` | Reply (threaded) |
| PUT | `/api/github/repos/[owner]/[repo]/discussions/[number]/comments/[id]/mark-answer` | Mark as answer |
| POST | `/api/github/repos/[owner]/[repo]/discussions/[number]/reactions` | Add reaction |
| GET | `/api/github/repos/[owner]/[repo]/discussions/categories` | List categories |

### New Pages & Components
- **`/{owner}/{repo}/discussions`** — List: category sidebar/tabs, title, author, category badge, comment count, answered badge, reactions summary
- **`/{owner}/{repo}/discussions/new`** — Create: category selector, title, markdown body with preview
- **`/{owner}/{repo}/discussions/[number]`** — Detail: body, reactions bar, threaded comments, "Mark as answer" for Q&A, upvotes
- **`discussion-comment.tsx`** — Nested replies, reactions, edit/delete own
- **`reaction-picker.tsx`** — Reusable emoji reaction bar (retrofit to issues/PRs too)
- **`discussions-tab.tsx`** — New tab in GitHubViewerPane (10th tab)

---

## Phase 10: User Profiles & Activity

**Goal:** User profiles, activity feeds, follow/unfollow. All @mentions and avatars link internally.

### New API Routes
| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/api/github/users/[username]` | User profile |
| GET | `/api/github/users/[username]/repos` | User's repos |
| GET | `/api/github/users/[username]/activity` | Recent events |
| GET | `/api/github/users/[username]/orgs` | User's orgs |
| PUT | `/api/github/user` | Update own profile |
| GET | `/api/github/user/following` | Who you follow |
| PUT | `/api/github/user/following/[username]` | Follow user |
| DELETE | `/api/github/user/following/[username]` | Unfollow user |
| GET | `/api/github/user/starred` | Your starred repos |

### New Pages & Components
- **`/{username}`** — Profile: avatar, bio, company/location/links, follower/following counts, follow/unfollow button, activity heatmap, pinned repos, recent activity feed
- **`activity-feed.tsx`** — Chronological events: "pushed to", "opened issue", "commented on PR", etc. Links to resources within RepoVault
- **`activity-heatmap.tsx`** — Contribution graph (green squares grid)
- **`user-card.tsx`** — Compact user display for collaborator lists, reviewers, assignees. Avatar + username, hover preview
- **`org-badge.tsx`** — Org avatar + name for profile sidebar

### Integration
- All `@username` mentions become clickable internal links
- Owner links in repo headers navigate to profile
- Avatars in comments/reviews/commits link to internal profiles

---

## Summary

| Phase | Focus | New Routes | New Components | Key Dependencies |
|-------|-------|------------|----------------|------------------|
| 1 | PR Workflow | 7 | 5 | — |
| 2 | Notifications | 5 | 4 | — |
| 3 | Code Editing | 6 | 5 | @monaco-editor/react |
| 4 | Actions Completion | 9 | 0 (existing enhanced) | tweetnacl |
| 5 | Repo Management | 18 | 2 pages | — |
| 6 | Releases | 8 | 5 | — |
| 7 | Gists | 11 | 4 | — |
| 8 | Wiki | 6 | 5 | — |
| 9 | Discussions | 10 | 6 | GraphQL helper |
| 10 | User Profiles | 9 | 5 | — |
| **Total** | | **89** | **41+** | |

**Execution order:** Phases 1 → 10 in sequence. After Phase 4, daily GitHub usage should drop to near-zero. Phases 5-10 close the long tail.
