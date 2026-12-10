# GitHub Frontend Proxy — Sub-Project Roadmap

## Vision

Transform RepoVault from a personal GitHub repo dashboard into a complete GitHub frontend proxy with power-user dashboard features. All GitHub workflows accessible through a cyberpunk-themed UI, powered by GitHub's REST and GraphQL APIs.

## Architecture Approach

- **Frontend Proxy**: GitHub remains the backend/git host. We build a complete alternative UI covering all workflows through the GitHub API.
- **Power Dashboard**: Layer on AI features, enhanced search, cross-repo analytics, and workflow optimizations that GitHub doesn't offer natively.

## Sub-Projects

Each sub-project gets its own spec, plan, and implementation cycle.

### 0. Core Platform (Foundation)

**Scope**: Infrastructure upgrades required before any feature expansion.

- Unified GitHub API client (Octokit with throttling + retry plugins)
- GraphQL client support alongside existing REST
- Type-safe API layer using `@octokit/openapi-types`
- Cache architecture upgrade: SQLite persistent cache + expanded in-memory LRU (100 -> 1000 entries)
- TanStack Query for server state management (replaces ad-hoc useEffect + fetch)
- Zustand for UI state, nuqs for URL state
- Route restructuring: `(viewer)` route group for full-screen code browser
- Auth scope expansion (add scopes for Discussions, Actions, etc.)
- `withGitHubSession` middleware HOF to eliminate auth boilerplate
- Rate limit transparency across all endpoints
- Fix middleware mismatch (guards `/dashboard/*` but pages live at `/`)

**Depends on**: Nothing
**Estimated complexity**: Medium-high

---

### 1. Code Browser

**Scope**: Full repository code browsing experience with syntax highlighting.

- File tree browser using Git Trees API (recursive fetch, virtualized rendering)
- Blob viewer with Shiki server-side syntax highlighting
- Line number linking (`#L42-L55`)
- Breadcrumb navigation matching GitHub's pattern
- Directory collapse for single-child paths (Refined GitHub pattern)
- Blame view (per-line commit attribution)
- Commit history per file
- Raw file download
- Binary file handling (images displayed, others download-linked)
- Monaco editor integration (optional, for future editing)

**Depends on**: Sub-project 0
**Key libraries**: Shiki, @tanstack/react-virtual, web-tree-sitter (optional)

---

### 2. Pull Requests

**Scope**: Full PR lifecycle from creation through merge.

- PR list page with filters (state, author, reviewer, label, milestone)
- PR detail page with conversation timeline
- Code review: inline comments, multi-line comments, suggested changes
- Diff viewer (unified + split view) with react-diff-view
- Review submission (approve, request changes, comment)
- Review thread resolution (GraphQL)
- CI/CD status display (check runs + commit statuses)
- Merge workflow (merge, squash, rebase) with conflict detection
- Draft PR toggle
- Auto-merge enable/disable
- PR branch update
- Labels, assignees, milestones, reviewers management

**Depends on**: Sub-projects 0, 1
**Key libraries**: react-diff-view, parse-diff
**API notes**: GraphQL essential for review decisions, thread resolution, draft toggle, auto-merge

---

### 3. Issues and Projects

**Scope**: Issue tracking, Discussions, and Projects v2 boards.

- Issues list with advanced filtering and search
- Issue detail with timeline, comments, reactions
- Issue CRUD (create, edit, close, reopen, lock, transfer)
- Labels CRUD and management
- Milestones CRUD and assignment
- Issue templates (fetch and render YAML form templates)
- Reactions on issues and comments
- GitHub Discussions (GraphQL-only): list, detail, create, comment, mark answer
- Projects v2 (GraphQL-only): board/table views, custom fields, item management
- Notifications integration

**Depends on**: Sub-project 0
**API notes**: Discussions and Projects v2 are entirely GraphQL — no REST fallback

---

### 4. Actions / CI-CD

**Scope**: GitHub Actions workflow monitoring and management.

- Workflow list and run history
- Run detail with job breakdown and step status
- Log viewer (download-based, polling for in-progress)
- Artifact list and download
- Manual workflow dispatch (workflow_dispatch trigger)
- Secrets and variables management (encrypted upload via LibSodium)
- Environment configuration (protection rules, reviewers, wait timers)
- Deployment approval/rejection
- Re-run workflows (full, failed-only, single job)
- Runner status (self-hosted)
- SSE/webhook integration for real-time status updates

**Depends on**: Sub-project 0
**API notes**: No real-time log streaming API — must poll or use webhooks for status

---

### 5. AI Layer

**Scope**: AI-powered features layered on top of GitHub workflows.

- PR summary generation (from diffs via GitHub Models API or Claude)
- AI-powered code review (vulnerability detection, style, bugs)
- Semantic code search (tree-sitter parsing + embedding-based similarity)
- Enhanced AI Scout (replace keyword scoring with embedding-based recommendations)
- AI commit message generation
- AI issue triage (auto-labeling, duplicate detection, priority suggestion)
- Dependency security analysis (SBOM + advisory matching)
- Activity pattern analysis (bus factor, anomaly detection, DORA metrics)
- Code intelligence via web-tree-sitter (go-to-definition, symbol outline)

**Depends on**: Sub-projects 0, 2
**Key considerations**: Privacy (what data leaves the machine), cost (token usage), model choice (GitHub Models API free tier vs Claude API vs self-hosted)

---

### 6. Search and Navigation

**Scope**: Global search, command palette, and explore/discover features.

- Command palette (Ctrl+K) using cmdk library
  - Navigation mode (recently visited, search repos/users)
  - `#` mode (issues/PRs), `@` mode (users/repos), `/` mode (files), `>` mode (commands)
  - Recency weighting from localStorage
- Global search across repos, code, issues, PRs, users
- Search result facets (tabs for different result types)
- Context-aware search scoping (auto-scope to current repo/org)
- Explore page with curated topics (from github/explore repo)
- Enhanced trending (existing + spoken language filter, developer trending)
- Markdown rendering via GitHub API with client-side Mermaid + KaTeX
- Keyboard shortcuts layer (`?` for help modal)
- Breadcrumb navigation system
- Progressive disclosure filters on search results

**Depends on**: Sub-project 0
**Key libraries**: cmdk, mermaid, katex
**API notes**: Code search limited to 9 req/min; trending has no official API

---

### 7. User and Social

**Scope**: User profiles, organizations, teams, and social features.

- User profile page (bio, contribution graph via GraphQL, pinned repos, social links)
- Organization pages (members, teams, repos)
- Team management (members, repos, nested teams)
- Followers/following management
- Gists CRUD (create, edit, list, star, fork, comments)
- Notification inbox (triage: read/unread/archived/muted, repo grouping)
- Activity feed (received events, user events, org events)
- Starring/watching management
- SSH keys, GPG keys management
- Email management

**Depends on**: Sub-project 0
**API notes**: Contribution graph and pinned repos are GraphQL-only; Sponsors are GraphQL-only; Notifications only work with classic PATs

---

### 8. Security

**Scope**: Security scanning, alerts, and advisory management.

- Dependabot alerts (list, detail, dismiss, assign)
- Code scanning alerts (list, detail, dismiss, SARIF upload)
- Secret scanning alerts (list, detail, resolve)
- Security advisory management (draft, publish, request CVE)
- Global advisory database search
- Dependency review (compare dependencies between commits)
- Branch protection rules and Rulesets management
- CODEOWNERS file viewing and validation
- Security overview dashboard (aggregated from individual alert APIs)
- Audit log viewer (Enterprise-gated)

**Depends on**: Sub-project 0
**API notes**: Many features require GHAS for private repos; security overview must be assembled from multiple endpoints

---

## Priority Order

**Phase 1 (Foundation + High-Impact Features)**:

1. Sub-project 0: Core Platform
2. Sub-project 1: Code Browser
3. Sub-project 6: Search and Navigation

**Phase 2 (Core Workflows)**:
4. Sub-project 2: Pull Requests
5. Sub-project 3: Issues and Projects

**Phase 3 (Operations + Intelligence)**:
6. Sub-project 4: Actions / CI-CD
7. Sub-project 5: AI Layer

**Phase 4 (Complete Coverage)**:
8. Sub-project 7: User and Social
9. Sub-project 8: Security

## Technical Stack Additions

| Category | Current | Addition |
|----------|---------|----------|
| GitHub API client | Raw fetch | Octokit + @octokit/openapi-types |
| GraphQL | None | @octokit/graphql + graphql-codegen |
| Server state | useEffect + fetch | TanStack Query v5 |
| UI state | useState + Context | Zustand (per-feature stores) |
| URL state | useSearchParams | nuqs |
| Syntax highlighting | None | Shiki (server-side) |
| Diff rendering | None | react-diff-view |
| Command palette | None | cmdk |
| Virtual lists | None | @tanstack/react-virtual |
| Markdown extras | react-markdown | + Mermaid, KaTeX |
| Cache | In-memory Map (100 entries) | lru-cache (1000) + SQLite persistent |

## Key Constraints

- **Rate limits**: 5,000 REST/hr, 5,000 GraphQL pts/hr, 30 search/min, 9 code search/min
- **Search cap**: 1,000 results max per query
- **Events**: 300 items, 30-day window
- **PR files**: 3,000 max, commits 250 max
- **No real-time**: Actions logs, trending, explore collections are not available via live API
- **GraphQL-only**: Discussions, Projects v2, contribution graph, sponsors, pinned repos
- **Enterprise-gated**: Audit log, security campaigns, evaluate-mode rulesets

---

*Created: 2026-03-20*
*Based on research from 10 parallel agents covering all GitHub API surfaces*
