# Issues & Projects Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build issue tracking (list, detail, create, edit, comments, labels, milestones) and wire up the Issues tab in the repo viewer.

**Architecture:** Issues use REST API (full CRUD). Issue list and detail are new pages in the `(viewer)` route group. Comments support reactions. Labels have color rendering. Discussions and Projects v2 (GraphQL-only) are deferred to a follow-up — this plan focuses on the core Issues experience.

**Tech Stack:** Octokit REST, TanStack Query, react-markdown (for issue/comment bodies)

**Depends on:** Sub-project 0 (Core Platform) — complete.

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `src/app/api/github/issues/[number]/route.ts` | Single issue detail + update |
| `src/app/api/github/issues/[number]/comments/route.ts` | Issue comments CRUD |
| `src/app/api/github/issues/create/route.ts` | Create new issue |
| `src/app/api/github/labels/route.ts` | List repo labels |
| `src/app/api/github/milestones/route.ts` | List repo milestones |
| `src/app/(viewer)/[owner]/[repo]/issues/page.tsx` | Issue list page |
| `src/app/(viewer)/[owner]/[repo]/issues/new/page.tsx` | New issue form |
| `src/app/(viewer)/[owner]/[repo]/issues/[number]/page.tsx` | Issue detail page |
| `src/components/issues/issue-list.tsx` | Issue list with filters |
| `src/components/issues/issue-detail.tsx` | Issue detail client component |
| `src/components/issues/issue-comment.tsx` | Single comment with reactions |
| `src/components/issues/issue-form.tsx` | Create/edit issue form |
| `src/components/issues/label-badge.tsx` | Colored label badge |
| `src/components/issues/milestone-badge.tsx` | Milestone progress badge |
| `src/components/issues/issue-status-badge.tsx` | Open/closed/not-planned badge |
| `src/components/issues/comment-form.tsx` | Add comment textarea |
| `src/hooks/use-issues.ts` | TanStack Query hooks for issue data |

### Modified Files

| File | Changes |
|------|---------|
| `src/app/(viewer)/[owner]/[repo]/layout.tsx` | Wire up Issues tab link |
| `src/app/api/github/issues/route.ts` | Refactor existing route to use withGitHubSession |

---

## Chunk 1: API Routes and Hooks

### Task 1: Refactor Existing Issues Route

The existing `src/app/api/github/issues/route.ts` uses the old pattern (manual auth + cachedGitHubFetch). Refactor to use `withGitHubSession` + Octokit while preserving the same response shape.

- GET params: owner, repo, state (open/closed/all), page, per_page, labels, milestone, assignee, sort, direction
- Filter out pull requests (items with `pull_request` key)
- Return: items array + pagination info

- [ ] Commit: `refactor: migrate /api/github/issues to withGitHubSession + Octokit`

### Task 2: Create Issue Detail API Route

Create `src/app/api/github/issues/[number]/route.ts`:

- GET: Fetch single issue via `octokit.rest.issues.get({ owner, repo, issue_number })`
- PATCH: Update issue via `octokit.rest.issues.update({ owner, repo, issue_number, ...body })`
  - Supports: title, body, state (open/closed), state_reason (completed/not_planned/reopened), labels, assignees, milestone
- Return full issue object

- [ ] Commit: `feat: add issue detail GET/PATCH API route`

### Task 3: Create Issue Comments API Route

Create `src/app/api/github/issues/[number]/comments/route.ts`:

- GET: List comments via `octokit.rest.issues.listComments({ owner, repo, issue_number, per_page: 50 })`
- POST: Create comment via `octokit.rest.issues.createComment({ owner, repo, issue_number, body })`
- Return: array of { id, user, body, created_at, updated_at, reactions, html_url }

- [ ] Commit: `feat: add issue comments list and create API route`

### Task 4: Create Issue + Labels + Milestones API Routes

Create `src/app/api/github/issues/create/route.ts`:
- POST: Create issue via `octokit.rest.issues.create({ owner, repo, title, body, labels, assignees, milestone })`

Create `src/app/api/github/labels/route.ts`:
- GET: List labels via `octokit.rest.issues.listLabelsForRepo({ owner, repo, per_page: 100 })`
- Return: array of { id, name, color, description }

Create `src/app/api/github/milestones/route.ts`:
- GET: List milestones via `octokit.rest.issues.listMilestones({ owner, repo, state: "open" })`
- Return: array of { number, title, description, state, open_issues, closed_issues, due_on }

- [ ] Commit: `feat: add create issue, labels, and milestones API routes`

### Task 5: Create TanStack Query Hooks

Create `src/hooks/use-issues.ts`:

```ts
useIssueList(owner, repo, state, page, labels?) — fetches issue list
useIssueDetail(owner, repo, number) — fetches single issue
useIssueComments(owner, repo, number) — fetches comments
useLabels(owner, repo) — fetches repo labels (staleTime: 10min)
useMilestones(owner, repo) — fetches repo milestones (staleTime: 10min)
useCreateIssue() — mutation for creating issues
useCreateComment(owner, repo, number) — mutation for adding comments
useUpdateIssue(owner, repo, number) — mutation for updating issue state/labels/etc
```

All mutations should invalidate related queries on success.

- [ ] Commit: `feat: add TanStack Query hooks for issues, labels, and milestones`

---

## Chunk 2: UI Components

### Task 6: Create Label and Status Badge Components

Create `src/components/issues/label-badge.tsx`:
- Props: name, color (6-char hex from GitHub)
- Renders as a small rounded badge with the label color as background
- Text color auto-contrasts (dark text on light bg, light text on dark bg)

Create `src/components/issues/issue-status-badge.tsx`:
- Props: state ("open"|"closed"), stateReason ("completed"|"not_planned"|"reopened"|null)
- Open: green CircleDot icon + "Open"
- Closed (completed): purple CheckCircle icon + "Closed"
- Closed (not planned): gray SkipForward icon + "Not planned"

Create `src/components/issues/milestone-badge.tsx`:
- Props: title, openIssues, closedIssues
- Shows milestone name + progress bar (closed/(open+closed) percentage)

- [ ] Commit: `feat: add label badge, issue status badge, and milestone badge components`

### Task 7: Create Issue Comment Component

Create `src/components/issues/issue-comment.tsx`:
- Props: comment object (user, body, created_at, reactions)
- Renders: author avatar + name, relative timestamp, markdown body (react-markdown + remarkGfm)
- Reactions row at bottom showing emoji counts if any
- Author association badge (OWNER, MEMBER, COLLABORATOR) if applicable

Create `src/components/issues/comment-form.tsx`:
- Textarea with markdown preview tab
- Submit button ("Comment")
- Uses useCreateComment mutation
- Clears textarea on success

- [ ] Commit: `feat: add issue comment and comment form components`

### Task 8: Create Issue List Component

Create `src/components/issues/issue-list.tsx`:
- Client component with Open/Closed tab filters
- Each issue row: status icon, title (link to detail), labels (colored badges), author, relative date, comment count
- Label filter dropdown (fetches from useLabels)
- Sort options: Newest, Oldest, Most commented, Recently updated
- Pagination
- "New Issue" button linking to `/{owner}/{repo}/issues/new`
- Loading skeleton, empty state

- [ ] Commit: `feat: add issue list component with filters and pagination`

---

## Chunk 3: Pages

### Task 9: Create Issue List Page

Create `src/app/(viewer)/[owner]/[repo]/issues/page.tsx`:
- Client component rendering IssueList
- Reads state/label filters from URL params via nuqs/useSearchParams

- [ ] Commit: `feat: add issues list page`

### Task 10: Create Issue Detail Page

Create `src/app/(viewer)/[owner]/[repo]/issues/[number]/page.tsx`:
- Client component using useIssueDetail and useIssueComments
- Layout: Issue title + number, status badge, author, timestamps at top
- Sidebar: labels, milestone, assignees
- Body: rendered markdown (react-markdown + remarkGfm)
- Comments list below body
- Comment form at bottom
- Close/Reopen button using useUpdateIssue mutation

- [ ] Commit: `feat: add issue detail page with comments and close/reopen`

### Task 11: Create New Issue Page

Create `src/app/(viewer)/[owner]/[repo]/issues/new/page.tsx`:
- Client component with issue creation form
- Title input, body textarea (with markdown preview)
- Label selector (multi-select from useLabels)
- Milestone selector (dropdown from useMilestones)
- Assignee selector
- Submit button using useCreateIssue mutation
- On success: redirect to the new issue detail page

- [ ] Commit: `feat: add new issue creation page`

### Task 12: Wire Up Issues Tab in Repo Layout

Modify `src/app/(viewer)/[owner]/[repo]/layout.tsx`:
- Change the disabled Issues `<span>` to a `<Link>` pointing to `/${owner}/${repo}/issues`
- Show open issue count badge from repoData.open_issues_count

- [ ] Commit: `feat: wire up Issues tab with count badge in repo layout`

---

## Verification Checklist

- [ ] `npm run build` passes
- [ ] Issue list loads at `/{owner}/{repo}/issues`
- [ ] Open/Closed filter works
- [ ] Label filter narrows results
- [ ] Issue detail loads at `/{owner}/{repo}/issues/{number}`
- [ ] Issue body renders markdown correctly
- [ ] Comments display with author, timestamp, reactions
- [ ] Comment form submits and appears in list
- [ ] Close/Reopen button works
- [ ] New issue form at `/{owner}/{repo}/issues/new` creates an issue
- [ ] Labels render with correct colors
- [ ] Issues tab is active in repo nav with count badge
- [ ] Existing features still work
