# Pull Requests Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full pull request experience — list, detail with conversation timeline, code review with inline comments, diff viewer, merge workflow, and CI status display.

**Architecture:** PR list and detail are new pages in the `(viewer)` route group. Diff rendering via react-diff-view. PR data fetched via both REST (diffs, merging) and GraphQL (review decisions, thread resolution). Existing repo layout tabs wired up.

**Tech Stack:** react-diff-view, parse-diff, Octokit REST + GraphQL, TanStack Query

**Depends on:** Sub-project 0 (Core Platform) — complete.

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `src/app/api/github/pulls/[number]/route.ts` | Single PR detail proxy |
| `src/app/api/github/pulls/[number]/files/route.ts` | PR changed files with patches |
| `src/app/api/github/pulls/[number]/reviews/route.ts` | PR reviews list |
| `src/app/api/github/pulls/[number]/comments/route.ts` | PR review comments |
| `src/app/api/github/pulls/[number]/merge/route.ts` | Merge PR endpoint |
| `src/app/api/github/checks/route.ts` | Check runs for a commit SHA |
| `src/app/(viewer)/[owner]/[repo]/pulls/page.tsx` | PR list page |
| `src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx` | PR detail page |
| `src/components/pulls/pr-list.tsx` | PR list with filters |
| `src/components/pulls/pr-detail.tsx` | PR detail client component |
| `src/components/pulls/pr-timeline.tsx` | Conversation timeline |
| `src/components/pulls/pr-diff-viewer.tsx` | File diff viewer (unified + split) |
| `src/components/pulls/pr-file-list.tsx` | Changed files summary |
| `src/components/pulls/pr-status-badge.tsx` | PR state badge (open/closed/merged/draft) |
| `src/components/pulls/pr-checks.tsx` | CI/CD check runs display |
| `src/components/pulls/pr-merge-box.tsx` | Merge controls (merge/squash/rebase) |
| `src/components/pulls/pr-review-form.tsx` | Submit review (approve/request changes/comment) |
| `src/hooks/use-pr.ts` | TanStack Query hooks for PR data |

### Modified Files

| File | Changes |
|------|---------|
| `package.json` | Add react-diff-view, parse-diff |
| `src/app/(viewer)/[owner]/[repo]/layout.tsx` | Wire up Pull Requests tab link |

---

## Chunk 1: Dependencies, API Routes, and Hooks

### Task 1: Install Dependencies

- [ ] Install react-diff-view and parse-diff:
```bash
npm install react-diff-view parse-diff
```
- [ ] Verify build, commit: `chore: add react-diff-view and parse-diff for PR diff rendering`

### Task 2: Create PR API Routes

Create these API routes using `withGitHubSession`:

**`src/app/api/github/pulls/[number]/route.ts`** — GET single PR:
- Fetch via `octokit.rest.pulls.get({ owner, repo, pull_number })`
- Return: title, body, state, draft, merged, mergeable, mergeable_state, head, base, user, labels, milestone, assignees, requested_reviewers, created_at, updated_at, merged_at, merge_commit_sha, html_url, additions, deletions, changed_files

**`src/app/api/github/pulls/[number]/files/route.ts`** — GET changed files:
- Fetch via `octokit.rest.pulls.listFiles({ owner, repo, pull_number, per_page: 100 })`
- Return: array of { filename, status, additions, deletions, changes, patch, previous_filename }

**`src/app/api/github/pulls/[number]/reviews/route.ts`** — GET reviews:
- Fetch via `octokit.rest.pulls.listReviews({ owner, repo, pull_number })`
- Return: array of { id, user, state (APPROVED/CHANGES_REQUESTED/COMMENTED/DISMISSED/PENDING), body, submitted_at, html_url }

**`src/app/api/github/pulls/[number]/comments/route.ts`** — GET review comments (inline):
- Fetch via `octokit.rest.pulls.listReviewComments({ owner, repo, pull_number, per_page: 100 })`
- Return: array of { id, path, line, side, body, user, created_at, updated_at, diff_hunk, in_reply_to_id }

**`src/app/api/github/pulls/[number]/merge/route.ts`** — PUT merge PR:
- Merge via `octokit.rest.pulls.merge({ owner, repo, pull_number, merge_method, sha })`
- Accept body: { merge_method: "merge"|"squash"|"rebase", sha }
- Return: { merged, message, sha }

**`src/app/api/github/checks/route.ts`** — GET check runs for a SHA:
- Fetch via `octokit.rest.checks.listForRef({ owner, repo, ref })`
- Also fetch commit status: `octokit.rest.repos.getCombinedStatusForRef({ owner, repo, ref })`
- Return: { checkRuns: [...], combinedStatus: { state, statuses } }

- [ ] Commit all routes: `feat: add PR detail, files, reviews, comments, merge, and checks API routes`

### Task 3: Create TanStack Query Hooks

Create `src/hooks/use-pr.ts` with hooks:

```ts
usePRList(owner, repo, state, page) — fetches /api/github/pulls?owner=&repo=&state=&page=
usePRDetail(owner, repo, number) — fetches /api/github/pulls/[number]
usePRFiles(owner, repo, number) — fetches /api/github/pulls/[number]/files
usePRReviews(owner, repo, number) — fetches /api/github/pulls/[number]/reviews
usePRComments(owner, repo, number) — fetches /api/github/pulls/[number]/comments
usePRChecks(owner, repo, sha) — fetches /api/github/checks?owner=&repo=&ref=
```

Stale times: list 2min, detail 1min, files 5min, reviews 1min, comments 1min, checks 30sec.

- [ ] Commit: `feat: add TanStack Query hooks for pull request data`

---

## Chunk 2: PR List Page

### Task 4: Create PR Status Badge Component

Create `src/components/pulls/pr-status-badge.tsx`:
- Props: state ("open"|"closed"), merged (boolean), draft (boolean)
- Open: green icon + "Open"
- Merged: purple icon + "Merged"
- Closed: red icon + "Closed"
- Draft: gray icon + "Draft"
- Uses lucide icons: GitPullRequest, GitMerge, GitPullRequestClosed

- [ ] Commit: `feat: add PR status badge component`

### Task 5: Create PR List Component and Page

Create `src/components/pulls/pr-list.tsx`:
- Client component with state filter tabs (Open / Closed)
- Each PR card shows: number, title, status badge, author avatar + name, created date, labels, review status indicator
- Click navigates to `/{owner}/{repo}/pulls/{number}`
- Pagination (Previous/Next)
- Loading skeleton

Create `src/app/(viewer)/[owner]/[repo]/pulls/page.tsx`:
- Client component using `usePRList` hook
- Renders PR list with filter tabs

- [ ] Commit: `feat: add pull requests list page with state filters`

### Task 6: Wire Up PR Tab in Repo Layout

Modify `src/app/(viewer)/[owner]/[repo]/layout.tsx`:
- Change the disabled Pull Requests `<span>` to a `<Link>` pointing to `/${owner}/${repo}/pulls`
- Keep same styling but remove `cursor-not-allowed opacity-50`

- [ ] Commit: `feat: wire up Pull Requests tab in repo layout`

---

## Chunk 3: PR Detail Page

### Task 7: Create PR Checks Component

Create `src/components/pulls/pr-checks.tsx`:
- Displays check runs and commit statuses for the PR head SHA
- Each check: name, status icon (success=green check, failure=red x, pending=yellow dot), conclusion, link
- Overall status summary at top

- [ ] Commit: `feat: add PR checks/CI status component`

### Task 8: Create PR Merge Box Component

Create `src/components/pulls/pr-merge-box.tsx`:
- Shows merge controls when PR is open and mergeable
- Dropdown to select merge method: Merge commit, Squash and merge, Rebase and merge
- Merge button (green when mergeable, disabled when blocked)
- Shows mergeable_state reason when blocked (conflicts, required checks failing, reviews needed)
- Calls PUT /api/github/pulls/[number]/merge on click
- Shows success/error after merge attempt

- [ ] Commit: `feat: add PR merge box with method selection`

### Task 9: Create PR Timeline Component

Create `src/components/pulls/pr-timeline.tsx`:
- Renders the PR conversation: body (markdown), review comments, status events
- PR body rendered with react-markdown
- Review comments shown with author, body, submitted_at, state badge
- Inline review comments grouped by file path

- [ ] Commit: `feat: add PR conversation timeline component`

### Task 10: Create PR Diff Viewer Component

Create `src/components/pulls/pr-diff-viewer.tsx`:
- Uses react-diff-view to render file diffs
- Parses patch data from the files API using parse-diff
- Toggle between unified and split view (stored in Zustand viewer store)
- File-by-file accordion: click filename to expand/collapse diff
- Shows additions/deletions count per file
- Color-coded: additions green, deletions red, on dark background

Create `src/components/pulls/pr-file-list.tsx`:
- Summary of all changed files: filename, status (added/modified/deleted/renamed), +/- counts
- Click jumps to that file's diff section

- [ ] Commit: `feat: add PR diff viewer with unified/split toggle and file list`

### Task 11: Create PR Detail Page

Create `src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx`:
- Client component using all PR hooks
- Layout: PR title + number, status badge, author, timestamps
- Two tabs: "Conversation" (timeline + merge box + checks) and "Files changed" (diff viewer + file list)
- Conversation tab: PR body, reviews, comments, checks summary, merge box at bottom
- Files tab: file list sidebar + diff viewer

- [ ] Commit: `feat: add PR detail page with conversation and files changed tabs`

---

## Chunk 4: Review Form (Stretch)

### Task 12: Create PR Review Form

Create `src/components/pulls/pr-review-form.tsx`:
- Textarea for review body
- Three submit buttons: Approve (green), Request Changes (red), Comment (gray)
- Calls POST /api/github/pulls/[number]/reviews with { event, body }
- Add review submission API route

- [ ] Commit: `feat: add PR review submission form`

---

## Verification Checklist

- [ ] `npm run build` passes
- [ ] PR list loads at `/{owner}/{repo}/pulls`
- [ ] Open/Closed filter works
- [ ] PR detail loads at `/{owner}/{repo}/pulls/{number}`
- [ ] Conversation tab shows PR body and reviews
- [ ] Files changed tab shows diffs with react-diff-view
- [ ] Unified/split toggle works
- [ ] CI checks display correctly
- [ ] Merge box shows when PR is open and mergeable
- [ ] Pull Requests tab is active in repo nav
