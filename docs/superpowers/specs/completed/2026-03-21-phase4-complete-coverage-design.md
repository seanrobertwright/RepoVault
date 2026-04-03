# Phase 4: Complete Coverage — Design Specification

## Overview

Phase 4 completes the GitHub frontend proxy by implementing Sub-project 7 (User & Social) and Sub-project 8 (Security). Both sub-projects run in parallel across 4 implementation phases using feature-sliced vertical delivery.

## Scope Decisions

- **Profiles**: Read-only display for all users/orgs (edit on GitHub)
- **Security**: Per-repo only (no global/org dashboard)
- **Gists**: Full CRUD with Monaco editor, public/starred discovery
- **Notifications**: Rebuilt from scratch with triage (archive, mute, repo grouping)
- **Branch protection & rulesets**: Full CRUD
- **Navigation**: Extend existing sidebar; add Security and Settings tabs to repo pages

## Implementation Phases

### Phase 4A: User Profiles + Org Pages
User and org profile display with contribution graphs and activity feeds.

### Phase 4B: Social Features + Gists
Followers/following, starring, gist CRUD with Monaco editor and discovery. Watching/unwatching repos is out of scope for Phase 4.

### Phase 4C: Security Alerts + Overview
Dependabot, code scanning, and secret scanning alert management per-repo. Security overview dashboard tab. Security advisories.

### Phase 4D: Protection, Account, Notifications
Branch protection rules and rulesets CRUD, CODEOWNERS viewer, SSH/GPG key management, email management, rebuilt notification inbox.

---

## Route Architecture

### Sub-project 7: User & Social — New Routes

**Dashboard layout (sidebar nav):**
- `/gists` — Browse your/starred/public gists
- `/gists/new` — Create new gist (Monaco editor)
- `/gists/[id]` — View gist detail
- `/gists/[id]/edit` — Edit gist (Monaco editor)
- `/notifications` — Rebuilt notification inbox (replaces existing)
- `/settings/keys` — SSH & GPG key management
- `/settings/emails` — Email management

**Viewer layout (full-screen):**
- `/[owner]` — User or org profile page (auto-detect type)
- `/orgs/[org]/teams` — Team list
- `/orgs/[org]/teams/[slug]` — Team detail (members, repos)
- `/orgs/[org]/members` — Org member list
- `/[owner]/followers` — Followers list
- `/[owner]/following` — Following list
- `/[owner]/stars` — Starred repos

### Sub-project 8: Security — New Routes

**Viewer layout (repo-scoped):**
- `/[owner]/[repo]/security` — Security overview tab
- `/[owner]/[repo]/security/dependabot` — Dependabot alerts list
- `/[owner]/[repo]/security/dependabot/[number]` — Alert detail
- `/[owner]/[repo]/security/code-scanning` — Code scanning alerts
- `/[owner]/[repo]/security/code-scanning/[number]` — Alert detail
- `/[owner]/[repo]/security/secret-scanning` — Secret scanning alerts
- `/[owner]/[repo]/security/secret-scanning/[number]` — Alert detail
- `/[owner]/[repo]/security/advisories` — Security advisories list
- `/[owner]/[repo]/security/advisories/new` — Draft advisory
- `/[owner]/[repo]/security/advisories/[ghsa]` — Advisory detail
- `/[owner]/[repo]/settings/branches` — Branch protection rules
- `/[owner]/[repo]/settings/rules` — Rulesets list
- `/[owner]/[repo]/settings/rules/new` — Create ruleset
- `/[owner]/[repo]/settings/rules/[id]` — Edit ruleset
- `/[owner]/[repo]/codeowners` — CODEOWNERS viewer

### Navigation Changes

**Sidebar additions:**
- Gists (new entry between Repos and Collections)
- Profile (new entry before Settings)
- Settings > Keys (new sub-entry)
- Settings > Emails (new sub-entry)
- Notifications (rebuilt, same position)

**Repo tab additions:**
- Security tab (after Actions)
- Settings tab (after Security)

---

## API Layer

All routes use the existing `withGitHubSession` pattern with Octokit. Repo-scoped routes accept `owner` and `repo` as query parameters, matching the existing convention used by issues, pulls, branches, checks, etc.

### User & Social API Routes (17 routes)

| Route | Methods | Purpose |
|-------|---------|---------|
| `/api/github/users/[username]` | GET | User/org profile data |
| `/api/github/users/[username]/repos` | GET | User's repos (pinned via GraphQL) |
| `/api/github/users/[username]/events` | GET | Activity feed |
| `/api/github/users/[username]/followers` | GET | Follower list |
| `/api/github/users/[username]/following` | GET, PUT, DELETE | Following list + follow/unfollow |
| `/api/github/users/[username]/starred` | GET | Starred repos |
| `/api/github/gists` | GET, POST | List/create gists |
| `/api/github/gists/[id]` | GET, PATCH, DELETE | Gist CRUD |
| `/api/github/gists/[id]/star` | PUT, DELETE | Star/unstar gist |
| `/api/github/gists/[id]/forks` | GET, POST | List/create gist forks |
| `/api/github/orgs/[org]` | GET | Org profile data (bio, meta, counts) |
| `/api/github/orgs/[org]/members` | GET | Org member list with roles, paginated |
| `/api/github/orgs/[org]/teams` | GET | Team list with member counts, paginated |
| `/api/github/orgs/[org]/teams/[slug]` | GET | Team detail (members, repos) |
| `/api/github/user/keys` | GET, POST, DELETE | SSH keys |
| `/api/github/user/gpg-keys` | GET, POST, DELETE | GPG keys |
| `/api/github/user/emails` | GET, POST, DELETE | Email management |

### Security API Routes (10 routes)

| Route | Methods | Purpose |
|-------|---------|---------|
| `/api/github/security/dependabot` | GET | Dependabot alerts (enhanced, replaces existing) |
| `/api/github/security/dependabot/[number]` | GET, PATCH | Alert detail + dismiss/assign |
| `/api/github/security/code-scanning` | GET | Code scanning alerts |
| `/api/github/security/code-scanning/[number]` | GET, PATCH | Alert detail + dismiss |
| `/api/github/security/secret-scanning` | GET | Secret scanning alerts |
| `/api/github/security/secret-scanning/[number]` | GET, PATCH | Alert detail + resolve |
| `/api/github/security/advisories` | GET, POST | List/draft advisories |
| `/api/github/security/advisories/[ghsa]` | GET, PATCH | Advisory detail + publish |
| `/api/github/repos/branch-protection` | GET, PUT, DELETE | Branch protection rules (separate from existing `/api/github/repos/branches` which handles branch creation) |
| `/api/github/repos/rulesets` | GET, POST, PATCH, DELETE | Rulesets CRUD |

### Notification API Routes (rebuilt, 5 routes)

The existing notification routes are replaced with enhanced versions:

| Route | Methods | Purpose |
|-------|---------|---------|
| `/api/github/notifications` | GET | List notifications with filters: `?state=unread\|read\|archived`, `?repo=owner/repo`, `?type=PullRequest\|Issue\|Discussion` |
| `/api/github/notifications/unread-count` | GET | Badge count (kept from existing) |
| `/api/github/notifications/[threadId]/read` | PATCH | Mark single thread as read |
| `/api/github/notifications/[threadId]/mute` | PUT, DELETE | Mute/unmute a thread (uses GitHub's subscription API to ignore) |
| `/api/github/notifications/read-all` | PUT | Bulk mark all as read, optional `?repo=owner/repo` scoping |

Archive state is managed client-side via localStorage (GitHub's API has no archive concept — only read/unread and subscription muting).

---

## React Query Hooks

| Hook | Purpose |
|------|---------|
| `use-user.ts` | Profile, followers, following, events, starred repos |
| `use-gists.ts` | Gist CRUD, starring, forking, listing |
| `use-orgs.ts` | Org profile, members, teams |
| `use-security.ts` | Dependabot, code scanning, secret scanning alerts |
| `use-advisories.ts` | Security advisory CRUD |
| `use-branch-protection.ts` | Branch protection rules and rulesets CRUD |
| `use-account.ts` | SSH keys, GPG keys, email management |
| `use-notifications.ts` | Rebuilt notification hooks (replaces existing) |

---

## Component Architecture

### User & Profile (~6 components)
- `ProfileSidebar` — Avatar, bio, meta info, follow button, follower/following counts
- `ContributionGraph` — GitHub-style heatmap using GraphQL contribution data, cyberpunk cyan theme
- `PinnedRepos` — 2-column grid of pinned repositories with language, stars, forks
- `ActivityFeed` — Timeline of recent events (pushes, PRs, stars, issues)
- `FollowerList` — Paginated user list with avatar, name, bio, follow/unfollow button
- `UserRepoList` — Sortable/filterable repository list for user profile

### Organization (~4 components)
- `OrgSidebar` — Org logo, description, meta info, member/team counts
- `MemberList` — Paginated org member list with roles
- `TeamList` — Team list with member counts and descriptions
- `TeamDetail` — Team members and associated repositories

### Gists (~5 components)
- `GistList` — Tabbed list (yours/starred/public) with code previews
- `GistCard` — Individual gist preview with filename, description, code snippet, stats
- `GistEditor` — Multi-file editor using Monaco, filename inputs, public/secret toggle
- `GistDetail` — Full gist view with all files rendered, comments, star/fork actions
- `GistForkList` — List of gist forks

### Notifications (~4 components, rebuilt)
- `NotificationInbox` — Full page with Unread/Read/Archived tabs, repo/type filters
- `NotificationGroup` — Notifications grouped by repository with group header
- `NotificationItem` — Individual notification with type icon, subject, reason, time, action buttons (mark read, mute, archive)
- `NotificationFilters` — Filter bar with repo selector, type selector, bulk actions

### Security Overview (~3 components)
- `SecurityOverview` — Dashboard with summary cards (Dependabot/code scanning/secret scanning counts by severity) and navigation cards
- `SeverityBadge` — Reusable severity indicator (critical/high/medium/low) with color coding
- `AlertFilters` — Filter bar with state toggle, severity, package, ecosystem dropdowns

### Alert Management (~4 components, shared across alert types)
- `AlertList` — Generic alert list component used by all 3 alert types
- `AlertDetail` — Generic alert detail with vulnerability info, CVSS, references
- `DependabotAlertDetail` — Dependabot-specific fields (package, manifest, fix version)
- `SecretScanningAlertDetail` — Secret-specific fields (secret type, location, validity)

### Security Advisories (~3 components)
- `AdvisoryList` — Published and draft advisories list
- `AdvisoryDetail` — Advisory view with CVSS, affected products, credits, references
- `AdvisoryForm` — Create/edit advisory form with affected product selector (used on `/advisories/new` for drafting, and inline on `/advisories/[ghsa]` detail page for editing existing drafts)

### Branch Protection (~4 components)
- `BranchRuleList` — List of branch protection rules with enabled protections as badges
- `BranchRuleForm` — Full rule editor with all protection options (required reviews, status checks, force push, deletions, signed commits, linear history)
- `RulesetList` — Rulesets list with enforcement status
- `RulesetForm` — Ruleset editor with target branches, bypass actors, rule configuration

### Account Management (~4 components)
- `SSHKeyList` — List SSH keys with title, fingerprint, created date, delete action
- `GPGKeyList` — List GPG keys with key ID, emails, expiry, delete action
- `KeyUploadForm` — Form to add new SSH or GPG key (title + key content textarea)
- `EmailList` — List emails with primary/verified badges, add/remove/set-primary actions

### CODEOWNERS (~1 component)
- `CodeownersViewer` — Parsed display of CODEOWNERS file showing patterns and assigned teams/users

**Total: ~38 new components**

---

## Data Flow

### GraphQL Requirements

The following features require GraphQL (no REST fallback):
- **Contribution graph**: `user.contributionsCollection` query
- **Pinned repos**: `user.pinnedItems` query

These are the first uses of `octokit.graphql()` in the codebase. The `/api/github/users/[username]` and `/api/github/users/[username]/repos` routes will call `octokit.graphql()` rather than `octokit.rest.*`. The token must have `read:user` scope.

All other features use REST via Octokit.

### File System Notes

- `/orgs/[org]/teams` and `/orgs/[org]/members` routes live at `(viewer)/orgs/[org]/teams/page.tsx` etc. Next.js correctly prefers the literal `orgs` segment over the `[owner]` dynamic segment.

### Existing Code Changes

- **Security API route** (`/api/github/security/route.ts`): Will be replaced by the new split routes (dependabot, code-scanning, secret-scanning). The existing route fetches both in one call — the new architecture separates them for independent loading and pagination.
- **Notification components** (`/components/notifications/*`): Will be rebuilt. The existing `NotificationBell` dropdown remains as-is, consuming only the `unread-count` route. The full inbox page (`/notifications`) gets a complete rewrite.
- **Notification hooks** (`use-notifications.ts`): Will be rebuilt to support filtering, archiving, muting. The `NotificationBell` component continues using the `useUnreadCount` hook (which calls `unread-count` route only).
- **Repo layout** (`/[owner]/[repo]/layout.tsx`): Add Security and Settings tabs.
- **Sidebar** (`layout.tsx` in dashboard): Add Gists, Profile entries.

### Error Handling

- Security features (GHAS) may not be available on all repos — components gracefully hide when APIs return 404
- Branch protection returns 404 when no rule exists for a branch and 403 when the caller lacks admin access — handle both gracefully
- GraphQL contribution data may be restricted for some users — show empty state
- Gist operations require appropriate token scopes — show clear error if scope is missing

---

## Testing Strategy

- Unit tests for data transformation utilities (severity sorting, contribution graph data mapping)
- Integration tests for API routes (mock Octokit responses)
- Component rendering tests for complex UI (alert filters, branch rule form)
- Reuse existing test patterns from `__tests__/` directory

---

## Mockups

Visual mockups are available in `.superpowers/brainstorm/1537-1774138260/`:
- `phase4-architecture.html` — Route and navigation architecture
- `user-profile-layout.html` — User and org profile page layouts
- `security-pages.html` — Security overview, alert list, alert detail, branch protection
- `gists-notifications.html` — Gist list, gist editor, notification inbox
