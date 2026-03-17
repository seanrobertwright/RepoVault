# Phase 6: Repo Shopping Cart - Context

**Gathered:** 2026-03-16
**Status:** Ready for planning

<domain>
## Phase Boundary

A project-based shopping cart system where users create named projects, each containing curated repos they're using or plan to use. Each project functions as a knowledgebase with per-repo notes, status tracking, and an auto-derived tech stack summary. Projects are a new top-level entity, separate from existing Collections.

</domain>

<decisions>
## Implementation Decisions

### Cart Identity & Model
- One cart per project — users create multiple projects for different work (Portfolio Site, ML Pipeline, etc.)
- Projects are a **separate concept** from Collections — own sidebar section, own data model
- Creation requires name + description
- Repos can belong to multiple projects, with a visual indicator showing overlap
- No limit on number of projects
- Projects support pinning (pinned float to top) and manual drag-and-drop reordering in sidebar
- Sidebar shows expandable Projects section with individual project names and repo counts

### Project Lifecycle
- Projects can be archived (hidden from main view but accessible via "Show archived")
- Archived projects are read-only reference — repos stay in vault when archived
- Name and description editable via inline edit on the project page

### Adding & Removing Repos
- Add from: dashboard repo list, trending page, scout suggestions, and inside the project page itself
- **Dropdown picker** for project selection: click "Add to Project" → dropdown lists projects → pick one → then pick status (two-step)
- Dropdown includes "+ New Project" at bottom for inline creation (name only for quick create)
- Already-added repos show as **disabled with label** in the dropdown (must go to project to remove)
- Bulk add supported via checkbox select on dashboard — select multiple repos, then "Add N to Project"
- Search scope when adding from inside project: **vault only** (no GitHub search)
- Removal: instant remove with undo toast
- No dedicated "move" action — users add to new project and remove from old one
- Manual drag-and-drop reordering of repos within a project
- **Inline animation** (green flash/checkmark) on successful add

### Knowledgebase Features
- **Notes per repo**: markdown-supported, rendered when not editing
- **Status tags**: fixed set — 🟢 Using, 🟡 Evaluating, 🔵 Planned, 🔴 Deprecated
- Status is **required when adding** (no default — user must pick)
- Two-step add flow: pick project → pick status
- Notes are optional with placeholder prompt: "Why is this in your project? How do you use it?"
- Notes edited via **inline expand** — click note icon to expand text area in place
- No filtering by status within a project (lists are small enough)
- **Auto-derived tech stack summary** from repo languages/topics shown in project header
- **Expandable README preview** per repo card (click to expand truncated README)

### Project List Page (All Projects Overview)
- **Card grid** layout with previews — each card shows name, description, repo count, 2-3 top repo names
- Quick actions per card: pin toggle, archive button, "..." menu (delete, edit)

### Project Detail Page
- Stats header: project name, description, repo count, top languages, last updated
- Tech stack bar derived from repo languages/topics
- Prominent **"+ Add Repos"** button in header
- **Card grid** layout for repos — responsive 2-3 columns
- Each repo card shows: name, stars, language, status tag, note preview, multi-project badge
- Multi-project badge: "In N projects" with hover tooltip listing which projects
- Clicking a repo card opens **split view** — project list on left, GitHub viewer (GitHubViewerPane) on right
- Split view panels are **resizable** (user can drag divider)

### Empty State
- Illustration + CTA: friendly icon, "No repos yet" message, guidance text, and [+ Add Repos] button

### Export
- Export project as Markdown or JSON via "..." menu — useful for sharing stack info

### Claude's Discretion
- Exact split view proportions and resize behavior
- Card grid responsive breakpoints
- Drag-and-drop library choice
- Inline animation specifics for add confirmation
- README truncation length
- Export format specifics
- Sidebar section collapse/expand behavior

</decisions>

<specifics>
## Specific Ideas

- Two-step dropdown for add flow: project picker → status picker, with "+ New Project" inline create
- Status tags use colored circle emoji indicators (🟢🟡🔵🔴) for quick visual scanning
- Project cards on list page show 2-3 top repo names as preview (like "next.js, tailwind...")
- Stack summary reads like: "TypeScript · React · Next.js · MDX · Tailwind · Prisma"
- Sidebar mirrors Collections pattern but with repo count: "Portfolio Site (12)"
- Note placeholder prompts users: "Why is this in your project? How do you use it?"

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 06-repo-shopping-cart*
*Context gathered: 2026-03-16*
