# Phase 15: Missing GitHub Viewer Tabs, User Vault, AI Improvements, and Issue/PR Slideout - Research

**Researched:** 2026-03-25
**Domain:** GitHub API integration, in-app viewer expansion, user following, AI personalization, security analysis
**Confidence:** MEDIUM

## Summary

Phase 15 is the largest feature phase yet, spanning five major areas: (1) adding six missing tabs to the GitHubViewerPane (Wiki, Actions, Projects, Security, Insights, Agents), (2) creating a User Vault for following/browsing GitHub users within the Dashboard, (3) improving Trending and AI Scout intelligence, (4) converting Issue/PR/Commit list items from link-outs to inline detail views with full interaction, and (5) integrating security analysis including Trustfall.

The existing codebase already has extensive GitHub API route infrastructure (`/api/github/actions/*`, `/api/github/security`, `/api/github/issues/*`, `/api/github/pulls/*`) and component scaffolding for actions (`src/components/actions/`), issues (`src/components/issues/`), and PRs (`src/components/pulls/`). The GitHubViewerPane currently has 7 tabs (readme, code, issues, prs, commits, management, about) and uses a consistent pattern: Tab union type, tab array with icons, and conditional rendering in a scrollable content area. The Code tab already demonstrates the "replace content within tab, back button to return" pattern via `selectedFile` state -- this same pattern must be replicated for Issues, PRs, and Commits.

**Primary recommendation:** Break this phase into 8-10 plans grouped by: (A) inline detail views for existing tabs (Issues/PRs/Commits), (B) new viewer tabs (Wiki, Actions, Projects, Security, Insights, Agents), (C) User Vault, (D) AI improvements, (E) cross-repo Security dashboard. Tackle inline detail views first since they establish the content-replacement pattern reused across all new tabs.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- All missing tabs (Wiki, Actions, Projects, Security, Insights, Agents) render content in-app -- no link-out stubs
- Full GitHub parity where possible -- not summarized overviews
- Wiki tab: full page render with markdown styling, sidebar page list for navigation between pages
- Actions tab: view workflow runs AND allow re-run and cancel actions from within the app
- Commits tab: currently links to GitHub -- must render inline with full diff view
- Management/Repo Settings: continue linking to GitHub (no in-app settings modification)
- User Vault discovery: search GitHub users by name/username + auto-suggest users from repos already in vault
- User Vault layout: profile panels -- larger cards showing recent activity, pinned repos, contribution graph preview
- User Vault navigation: sub-section within Dashboard (not a separate sidebar item)
- User repos: clicking a user's repo opens the standard GitHubViewerPane slideout sheet
- Issue/PR detail: clicking replaces the tab content (back button returns to list) -- same pattern as Code tab file viewer
- Full comment thread rendered inline with author avatars, timestamps, and markdown
- Full interaction: users can comment, close issues, approve/merge PRs, add labels from within the app
- Commits: full diff view with syntax highlighting, file-by-file changes
- All detail views use the existing slideout sheet -- no separate views or sidebar disappearing
- Trending: improve across all three axes -- relevance, freshness, and presentation
- Trending data: on-demand refresh when user visits or clicks refresh -- no background polling
- AI Scout: better recommendations, conversational refinement ("more like this", "less frontend"), new discovery signals
- Per-repo Security tab: Dependabot alerts, code scanning results, and Trustfall analysis
- Cross-repo Security dashboard: standalone sidebar page showing security overview across all vault repos
- Research Trustfall integration for supply chain security analysis

### Claude's Discretion
(None specified -- all major decisions were locked)

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope
</user_constraints>

## Standard Stack

### Core (Already Installed)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| react-markdown | ^10.1.0 | Wiki page rendering with GFM | Already used for README rendering |
| rehype-raw + rehype-sanitize | ^7.0.0 / ^6.0.0 | Safe HTML in markdown | Already in project |
| remark-gfm | ^4.0.1 | GitHub Flavored Markdown tables, task lists | Already in project |
| react-diff-view | ^3.3.2 | Diff rendering for commits and PR file changes | Already installed |
| parse-diff | ^0.11.1 | Parse unified diff format from GitHub API | Already installed |
| shiki | ^4.0.2 | Syntax highlighting for diffs and code blocks | Already in project, synthwave-84 theme |
| octokit | ^5.0.5 | GitHub API client with throttling and retry | Already configured with plugins |
| @tanstack/react-query | ^5.91.3 | Data fetching and caching | Already in project |
| zustand | ^5.0.12 | Client-side state management | Already in project |
| lucide-react | ^0.575.0 | Icons for all new tabs | Already in project |

### New Dependencies Needed
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| (none) | - | - | All required libraries are already installed |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| react-diff-view for commit diffs | react-diff-viewer-continued | react-diff-view already installed and more feature-rich with token system for syntax highlighting |
| REST API for wiki pages | Git clone via API | GitHub has NO REST API for wiki content; must use Contents API on the `.wiki` repo or raw URL access |
| REST API for Projects v2 | GraphQL API | Projects v2 is GraphQL-only; REST API only supports classic projects |
| REST API for contribution graphs | GraphQL API | Contribution calendar data only available via GraphQL `contributionsCollection` |

**Installation:**
```bash
# No new packages needed -- all dependencies already in package.json
```

## Architecture Patterns

### Recommended Project Structure
```
src/
├── components/
│   ├── github-viewer/
│   │   ├── GitHubViewerPane.tsx     # Expand Tab type, add new tab entries
│   │   ├── IssuesTab.tsx            # Add detail view state (like Code tab's selectedFile)
│   │   ├── PullRequestsTab.tsx      # Add detail view state
│   │   ├── CommitsTab.tsx           # Add detail view state with diff rendering
│   │   ├── WikiTab.tsx              # NEW: wiki page list + page content viewer
│   │   ├── ActionsTab.tsx           # NEW: workflow runs, re-run, cancel
│   │   ├── ProjectsTab.tsx          # NEW: Projects v2 boards via GraphQL
│   │   ├── SecurityTab.tsx          # NEW: Dependabot + code scanning + Trustfall
│   │   ├── InsightsTab.tsx          # NEW: contributor stats, commit activity, code frequency
│   │   └── AgentsTab.tsx            # NEW: GitHub Copilot/agents info
│   ├── issues/
│   │   ├── issue-detail.tsx         # NEW: full issue detail with comments
│   │   └── (existing components)
│   ├── pulls/
│   │   ├── pr-detail.tsx            # NEW: full PR detail with timeline, diff, reviews
│   │   └── (existing components)
│   ├── commits/
│   │   └── commit-detail.tsx        # NEW: commit diff view with file-by-file changes
│   ├── user-vault/
│   │   ├── user-search.tsx          # NEW: search GitHub users
│   │   ├── user-profile-panel.tsx   # NEW: user card with activity, repos, contributions
│   │   └── followed-users-section.tsx # NEW: section within Dashboard
│   └── security/
│       └── security-dashboard.tsx   # NEW: cross-repo security overview
├── app/
│   ├── (dashboard)/
│   │   └── security/               # NEW: sidebar-accessible security dashboard page
│   └── api/
│       ├── github/
│       │   ├── wiki/               # NEW: wiki pages endpoint
│       │   ├── projects/           # NEW: Projects v2 GraphQL proxy
│       │   ├── users/              # NEW: user profile, repos, activity
│       │   └── graphql/            # NEW: generic GraphQL proxy for contribution data
│       └── user-vault/             # NEW: CRUD for followed users
├── hooks/
│   ├── use-issue-detail.ts         # NEW: fetch issue + comments
│   ├── use-pr-detail.ts            # NEW: fetch PR + timeline + diff
│   ├── use-commit-detail.ts        # NEW: fetch commit + diff
│   └── use-user-vault.ts           # NEW: followed users management
└── prisma/
    └── schema.prisma               # ADD: FollowedUser model
```

### Pattern 1: In-Tab Content Replacement (Detail View)
**What:** Replace list content with detail view within the same tab, using local state.
**When to use:** Issues, PRs, Commits tabs -- any list-to-detail navigation.
**Example:**
```typescript
// Pattern from existing Code tab in GitHubViewerPane.tsx (lines 327-356)
// IssuesTab should follow this same pattern:

export function IssuesTab({ owner, name, onRateLimitUpdate }: IssuesTabProps) {
  const [selectedIssue, setSelectedIssue] = useState<number | null>(null);
  // ... existing list state ...

  if (selectedIssue !== null) {
    return (
      <IssueDetail
        owner={owner}
        name={name}
        number={selectedIssue}
        onBack={() => setSelectedIssue(null)}
        onRateLimitUpdate={onRateLimitUpdate}
      />
    );
  }

  // ... existing list rendering, but onClick sets selectedIssue instead of Link ...
}
```

### Pattern 2: API Route with withGitHubSession
**What:** Consistent pattern for GitHub API proxy routes.
**When to use:** All new API routes that need GitHub authentication.
**Example:**
```typescript
// Pattern from src/lib/with-github-session.ts -- used by ALL existing GitHub API routes
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, session) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  // ... use octokit for API calls ...
});
```

### Pattern 3: GraphQL Proxy for Projects v2 and Contribution Data
**What:** Server-side GraphQL query proxy using octokit's graphql method.
**When to use:** Projects v2 (no REST API), contribution graphs (no REST API).
**Example:**
```typescript
// octokit has built-in graphql support
export const GET = withGitHubSession(async (req, octokit) => {
  const data = await octokit.graphql(`
    query($owner: String!, $repo: String!) {
      repository(owner: $owner, name: $repo) {
        projectsV2(first: 10) {
          nodes {
            title
            shortDescription
            url
            items(first: 20) {
              nodes { ... }
            }
          }
        }
      }
    }
  `, { owner, repo });
  return NextResponse.json(data);
});
```

### Pattern 4: Dashboard Sub-Section (User Vault)
**What:** New section within existing Dashboard page, not a separate sidebar route.
**When to use:** User Vault -- "Following" or "Users" section within dashboard-client.tsx.
**Example:**
```typescript
// In dashboard-client.tsx, add a collapsible section:
{/* User Vault Section */}
<section className="...">
  <h2>Following</h2>
  <FollowedUsersSection onViewerOpen={handleViewerOpen} />
</section>
```

### Anti-Patterns to Avoid
- **Opening new pages/routes for detail views:** All issue/PR/commit details MUST render inside the existing Sheet slideout, replacing tab content with a back button.
- **Using REST API for Projects v2:** GitHub Projects v2 has NO REST API. Must use GraphQL.
- **Direct wiki REST API calls:** GitHub has no REST API for wiki content. Must use the Contents API targeting the `.wiki` repo suffix or raw content URLs.
- **Background polling for trending:** User decision: on-demand refresh only.
- **Creating a separate sidebar item for User Vault:** Must be a Dashboard sub-section.
- **Separate viewer for user repos:** Must open the standard GitHubViewerPane Sheet.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Diff rendering | Custom diff parser/renderer | react-diff-view + parse-diff | Already installed; handles unified/split view, syntax highlighting via token system |
| Markdown rendering | Custom markdown parser | react-markdown + remark-gfm + rehype-raw | Already in project via ReadmeViewer and enhanced-markdown |
| GitHub API auth/throttling | Custom fetch with retry | octokit with throttling + retry plugins | Already configured in github-client.ts |
| Rate limit tracking | Custom rate limit logic | Existing onRateLimitUpdate callback pattern | All tabs already use this pattern |
| Syntax highlighting in diffs | Custom highlighter | shiki with synthwave-84 theme | Already configured as singleton in shiki.ts |
| Contribution graph rendering | Custom SVG grid | Use GitHub's color data from GraphQL response | GraphQL returns color hex values per day |

**Key insight:** The codebase already has ~90% of the infrastructure needed. The existing patterns for tabs, API routes, detail views (Code tab), markdown rendering, and diff viewing just need to be extended and wired together. No new libraries are required.

## Common Pitfalls

### Pitfall 1: GitHub Wiki Has No REST API
**What goes wrong:** Attempting to fetch wiki pages via `/repos/{owner}/{repo}/wikis` -- this endpoint does not exist.
**Why it happens:** Wikis are separate git repositories, not first-class REST API resources.
**How to avoid:** Access wiki content via the Contents API targeting `{owner}/{repo}.wiki` as the repo name, or fetch raw markdown from `https://raw.githubusercontent.com/wiki/{owner}/{repo}/{PageName}.md`. The page list can be obtained via the Git Trees API on the `.wiki` repo.
**Warning signs:** 404 errors when trying to access wiki-specific REST endpoints.

### Pitfall 2: Projects v2 Requires GraphQL
**What goes wrong:** Trying to use REST API endpoints for project boards and finding only "classic" project data.
**Why it happens:** GitHub migrated to Projects v2 which is entirely GraphQL-based. REST API only returns classic projects (deprecated).
**How to avoid:** Use octokit.graphql() to query `repository.projectsV2`. Requires `read:project` scope -- the current auth scope (`repo`) may cover this, but verify.
**Warning signs:** Empty project lists despite repos having Projects v2 boards.

### Pitfall 3: Contribution Graph Data Requires GraphQL
**What goes wrong:** No REST API endpoint returns the contribution calendar/heatmap data shown on GitHub profiles.
**Why it happens:** GitHub only exposes this via GraphQL's `contributionsCollection.contributionCalendar`.
**How to avoid:** Use octokit.graphql() with the `user.contributionsCollection` query. Requires `read:user` scope (already in auth config via `read:user`).
**Warning signs:** Finding no REST endpoint for user contributions.

### Pitfall 4: Tab Count Overflow in GitHubViewerPane
**What goes wrong:** Adding 6 new tabs (Wiki, Actions, Projects, Security, Insights, Agents) to the existing 7 tabs = 13 tabs total. The horizontal tab bar will overflow the 860px sheet width.
**Why it happens:** Current tab bar is a simple flex row with no scrolling or overflow handling.
**How to avoid:** Implement a scrollable tab bar with overflow indicators, or group tabs into primary/secondary rows, or use a "More" dropdown for less-common tabs.
**Warning signs:** Tabs wrapping to multiple lines or being clipped.

### Pitfall 5: Security Endpoints Require Specific Permissions
**What goes wrong:** Dependabot and code scanning endpoints return 403 or empty results.
**Why it happens:** These endpoints require `security_events` scope for private repos. The current OAuth scope is `read:user repo read:discussion read:org workflow` -- the `repo` scope includes `security_events` for repos the user has access to, but some organizations may restrict this.
**How to avoid:** The existing `/api/github/security` route already handles this with `.catch(() => [])` fallbacks. New security components should follow the same graceful degradation pattern.
**Warning signs:** Empty security data for repos where alerts are known to exist.

### Pitfall 6: Trustfall is a Rust/WASM Tool, Not a Node.js Library
**What goes wrong:** Trying to `npm install trustfall` -- no such npm package exists.
**Why it happens:** Trustfall is a Rust query engine. While it has WASM and Python bindings, there is no official npm package for Node.js integration.
**How to avoid:** For supply chain security analysis, use GitHub's built-in Dependabot alerts + code scanning APIs (already partially implemented). For Trustfall-style analysis, consider: (a) calling the `cargo-semver-checks` tool as a subprocess, (b) using the Trustfall WASM build in-browser, or (c) implementing supply chain analysis using GitHub's dependency graph API instead.
**Warning signs:** npm install failures for trustfall.

### Pitfall 7: IssuesTab Currently Uses Next.js Link Component for Navigation
**What goes wrong:** The current IssuesTab renders items as `<Link href="/{owner}/{name}/issues/{number}">` which navigates away from the slideout sheet entirely.
**Why it happens:** Original implementation was route-based before the slideout sheet pattern was established.
**How to avoid:** Replace `<Link>` with `<button onClick={() => setSelectedIssue(issue.number)}>` to trigger in-tab content replacement. Same for PullRequestsTab.
**Warning signs:** Clicking an issue/PR in the sheet causes full page navigation.

## Code Examples

### Verified: In-Tab Content Replacement Pattern (from existing Code tab)
```typescript
// Source: src/components/github-viewer/GitHubViewerPane.tsx lines 327-356
// This pattern is the model for issue/PR/commit detail views:
activeTab === "code" ? (
  selectedFile ? (
    <FileContentPanel
      owner={repo.owner}
      name={repo.name}
      branch={githubInfo?.defaultBranch ?? "main"}
      filePath={selectedFile.path}
      onBack={() => {
        const dir = selectedFile.path.includes("/")
          ? selectedFile.path.substring(0, selectedFile.path.lastIndexOf("/"))
          : "";
        setTreeInitialPath(dir);
        setSelectedFile(null);
      }}
    />
  ) : (
    <FileTreeBrowser /* ... */ onFileSelect={(path) => setSelectedFile({ path })} />
  )
)
```

### Verified: GitHub API Route Pattern (from existing security route)
```typescript
// Source: src/app/api/github/security/route.ts
export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");

  const [dependabotAlerts, codeScanning] = await Promise.all([
    octokit.rest.dependabot.listAlertsForRepo({ owner, repo, state: "open", per_page: 100 })
      .then(r => r.data).catch(() => []),
    octokit.rest.codeScanning.listAlertsForRepo({ owner, repo, state: "open", per_page: 100 })
      .then(r => r.data).catch(() => []),
  ]);
  // ... transform and return ...
});
```

### Verified: CommitsTab Currently Links to GitHub (needs inline replacement)
```typescript
// Source: src/components/github-viewer/CommitsTab.tsx lines 151-177
// CURRENT: Opens GitHub in new tab
<a href={commit.html_url} target="_blank" rel="noopener noreferrer" /* ... */>
  <span className="text-xs text-primary font-mono">{commit.sha.slice(0, 7)}</span>
  <span className="text-sm text-foreground truncate">{commit.commit.message.split("\n")[0]}</span>
</a>
// NEEDED: Replace with onClick handler that sets selectedCommit state
```

### Verified: IssuesTab Currently Uses Link (needs inline replacement)
```typescript
// Source: src/components/github-viewer/IssuesTab.tsx lines 194-230
// CURRENT: Next.js Link navigates away
<Link key={issue.number} href={`/${owner}/${name}/issues/${issue.number}`} /* ... */>
// NEEDED: Replace with button/div onClick that sets selectedIssue state
```

### Example: GraphQL Query for Projects v2
```typescript
// Pattern for new /api/github/projects route
const data = await octokit.graphql(`
  query($owner: String!, $repo: String!) {
    repository(owner: $owner, name: $repo) {
      projectsV2(first: 10) {
        nodes {
          id
          title
          shortDescription
          url
          closed
          items(first: 50) {
            nodes {
              id
              type
              content {
                ... on Issue { title number state }
                ... on PullRequest { title number state }
                ... on DraftIssue { title }
              }
              fieldValues(first: 10) {
                nodes {
                  ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2FieldCommon { name } } }
                  ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2FieldCommon { name } } }
                }
              }
            }
          }
        }
      }
    }
  }
`, { owner, repo });
```

### Example: GraphQL Query for User Contribution Calendar
```typescript
// Pattern for new /api/github/users/[login]/contributions route
const data = await octokit.graphql(`
  query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              color
            }
          }
        }
      }
    }
  }
`, { login });
```

### Example: Wiki Pages via Contents API on .wiki Repo
```typescript
// Pattern for new /api/github/wiki route
// Wiki repos are accessed as {repo}.wiki
export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const page = req.nextUrl.searchParams.get("page"); // optional specific page

  if (page) {
    // Fetch specific wiki page content
    const { data } = await octokit.rest.repos.getContent({
      owner,
      repo: `${repo}.wiki`,
      path: `${page}.md`,
    });
    return NextResponse.json({ content: Buffer.from(data.content, 'base64').toString('utf-8'), name: page });
  }

  // List all wiki pages via tree API
  const { data: tree } = await octokit.rest.git.getTree({
    owner,
    repo: `${repo}.wiki`,
    tree_sha: "master",
    recursive: "true",
  });
  const pages = tree.tree
    .filter(item => item.path?.endsWith('.md'))
    .map(item => ({ name: item.path!.replace('.md', ''), path: item.path }));
  return NextResponse.json({ pages });
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| GitHub Classic Projects (REST) | Projects v2 (GraphQL only) | 2023 | Must use GraphQL for project boards |
| Wiki REST API (never existed) | Wiki content via .wiki git repo | Always | Access wiki as separate repo |
| Route-based issue/PR views | In-pane detail views (sheet) | Phase 8-9 pattern | All detail views stay within slideout |
| Static trending data | On-demand refresh with personalization | Phase 15 | No background polling, better relevance |

**Deprecated/outdated:**
- Classic Project boards: GitHub deprecated these in favor of Projects v2. REST API endpoints for projects return classic data only.
- GraphQL Explorer: Removed from GitHub docs Nov 2025. Use `gh api graphql` CLI or octokit.graphql() instead.

## Open Questions

1. **Trustfall Integration Feasibility**
   - What we know: Trustfall is a Rust query engine with WASM bindings but no npm package. It powers cargo-semver-checks for Rust crate analysis.
   - What's unclear: Whether WASM bundle size is acceptable for client-side use, and what data sources it can query for supply chain analysis in a web context.
   - Recommendation: For Phase 15, implement security analysis using GitHub's Dependabot + code scanning APIs (already partially built). Add a placeholder "Trustfall Analysis" section that shows dependency graph data from GitHub's API. Defer actual Trustfall WASM integration to a future phase if the GitHub-native data proves insufficient.

2. **GitHub "Agents" Tab Content**
   - What we know: GitHub Copilot Agents is a relatively new feature area.
   - What's unclear: What specific API endpoints or data would populate an "Agents" tab. GitHub Copilot metrics may require enterprise-level APIs.
   - Recommendation: Research available Copilot/agent-related API endpoints. If none are accessible with standard OAuth, implement as a GitHub Copilot status/usage overview using publicly available data, or defer until GitHub provides better API access.

3. **OAuth Scope for Projects v2 GraphQL**
   - What we know: Current scope is `read:user repo read:discussion read:org workflow`. Projects v2 queries may need `read:project` scope.
   - What's unclear: Whether the existing `repo` scope grants implicit `read:project` access.
   - Recommendation: Test with existing scopes first. If 403 errors occur on projectsV2 queries, add `read:project` to the OAuth scope in auth.ts.

4. **Insights Tab Data Sources**
   - What we know: GitHub REST API has repository statistics endpoints (commit activity, code frequency, contributors, punch card) at `/repos/{owner}/{repo}/stats/*`.
   - What's unclear: Whether these endpoints return data reliably (GitHub generates stats asynchronously and may return 202 status initially).
   - Recommendation: Use the stats endpoints with retry logic (poll on 202 responses). Display contributor rankings, commit frequency charts, language breakdown.

5. **Database Schema for User Vault**
   - What we know: Need to persist followed users per user account.
   - What's unclear: Whether to store user profile data locally or always fetch fresh from GitHub API.
   - Recommendation: Store minimal data (GitHub login, followed timestamp) in a new `FollowedUser` model. Always fetch fresh profile data, pinned repos, and contributions from GitHub API on demand.

## Sources

### Primary (HIGH confidence)
- Codebase analysis: GitHubViewerPane.tsx, CommitsTab.tsx, IssuesTab.tsx, PullRequestsTab.tsx -- verified current tab structure, navigation patterns, and link-out behavior
- Codebase analysis: `/api/github/security/route.ts` -- verified existing Dependabot + code scanning integration
- Codebase analysis: `/api/github/actions/*` -- verified extensive Actions API route infrastructure exists
- Codebase analysis: `src/components/actions/*` -- verified 14 action-related components already exist
- Codebase analysis: `src/components/issues/*`, `src/components/pulls/*` -- verified comment, timeline, diff, merge, review components exist
- Codebase analysis: `src/lib/auth.ts` -- verified OAuth scopes: `read:user repo read:discussion read:org workflow`
- Codebase analysis: `package.json` -- verified react-diff-view, parse-diff, react-markdown already installed

### Secondary (MEDIUM confidence)
- [GitHub REST API Docs - Dependabot Alerts](https://docs.github.com/en/rest/dependabot/alerts) -- Dependabot alert endpoints verified
- [GitHub REST API Docs - Code Scanning](https://docs.github.com/en/rest/code-scanning/code-scanning) -- Code scanning endpoints verified
- [GitHub Docs - Projects API](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-api-to-manage-projects) -- Projects v2 requires GraphQL confirmed
- [GitHub Community Discussion #102891](https://github.com/orgs/community/discussions/102891) -- No REST API for wiki pages confirmed
- [GitHub Community Discussion #68564](https://github.com/orgs/community/discussions/68564) -- Wiki as separate git repo confirmed
- [Medium: Contribution Graph via GraphQL](https://medium.com/@yuichkun/how-to-retrieve-contribution-graph-data-from-the-github-api-dc3a151b4af) -- GraphQL contributionsCollection pattern
- [Trustfall GitHub Repository](https://github.com/obi1kenobi/trustfall) -- Rust/WASM query engine, no npm package

### Tertiary (LOW confidence)
- GitHub Agents/Copilot API availability -- could not verify specific endpoints for non-enterprise users
- Trustfall WASM bundle size and browser compatibility -- not verified

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all libraries already installed and verified in package.json
- Architecture: HIGH -- patterns directly observed in existing codebase (Code tab detail view, API routes, tab structure)
- New tab APIs: MEDIUM -- Wiki (no REST API, must use .wiki repo workaround), Projects v2 (GraphQL only), Contributions (GraphQL only) all verified via docs but not tested
- Trustfall: LOW -- Rust/WASM tool with no npm package; integration path unclear
- Agents tab: LOW -- GitHub Copilot agent APIs not verified for standard OAuth users
- Pitfalls: HIGH -- directly observed current link-out behavior in code, verified API limitations

**Research date:** 2026-03-25
**Valid until:** 2026-04-25 (stable -- primarily extending existing patterns)
