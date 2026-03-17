# Phase 6: Repo Shopping Cart - Research

**Researched:** 2026-03-16
**Domain:** Full-stack feature: Prisma data model, Next.js API routes, React UI components (card grids, split views, drag-and-drop, markdown editing)
**Confidence:** HIGH

## Summary

This phase adds a "Projects" system -- a new top-level entity separate from Collections. Each project is a curated knowledgebase of repos with per-repo status tracking, markdown notes, and auto-derived tech stack summaries. The feature requires new Prisma models, API routes, and multiple UI surfaces (sidebar section, project list page, project detail page with split view, and "Add to Project" dropdowns embedded across the app).

The existing codebase provides strong patterns to follow. Collections already demonstrate the full CRUD lifecycle (Prisma model, API routes, list/detail pages, dropdown add-buttons, sidebar navigation). The new Projects system can closely mirror these patterns while adding the extra fields for status, notes, ordering, pinning, and archiving. The codebase uses Next.js 16 App Router, Prisma 7.4 with SQLite, React 19, Tailwind CSS 4, and lucide-react for icons.

**Primary recommendation:** Model Projects as a parallel entity to Collections with a richer join table (ProjectRepo) that holds status, notes, and sort order. Follow existing patterns for API routes, page structure, and component organization. Add `@dnd-kit/core` + `@dnd-kit/sortable` for drag-and-drop reordering, and `react-resizable-panels` for the split view.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- One cart per project; users create multiple named projects
- Projects are **separate from Collections** -- own sidebar section, own data model
- Creation requires name + description
- Repos can belong to multiple projects, with visual overlap indicator ("In N projects" badge)
- Projects support pinning and manual drag-and-drop reordering in sidebar
- Sidebar shows expandable Projects section with project names and repo counts
- Projects can be archived (hidden from main view, read-only, repos stay in vault)
- Name and description editable via inline edit on project page
- Add from: dashboard, trending, scout, and inside project page (vault-only search inside project)
- **Dropdown picker**: "Add to Project" -> dropdown lists projects -> pick one -> pick status (two-step)
- Dropdown includes "+ New Project" for inline creation (name only)
- Already-added repos show as **disabled with label** in dropdown
- Bulk add via checkbox select on dashboard
- Manual drag-and-drop reordering of repos within a project
- **Inline animation** (green flash/checkmark) on successful add
- Removal: instant remove with undo toast
- **Notes per repo**: markdown-supported, rendered when not editing
- **Status tags**: fixed set -- Using, Evaluating, Planned, Deprecated (with colored circle emoji)
- Status is **required when adding** (no default)
- Notes optional with placeholder prompt
- Notes edited via inline expand (click icon to expand textarea)
- **Auto-derived tech stack summary** from repo languages/topics in project header
- **Expandable README preview** per repo card
- **Project list page**: card grid with name, description, repo count, 2-3 top repo names; quick actions (pin, archive, delete, edit)
- **Project detail page**: stats header, tech stack bar, "+ Add Repos" button, card grid (2-3 columns), multi-project badge, split view with GitHubViewerPane on click
- Split view panels are **resizable**
- Empty state with illustration + CTA
- Export project as Markdown or JSON

### Claude's Discretion
- Exact split view proportions and resize behavior
- Card grid responsive breakpoints
- Drag-and-drop library choice
- Inline animation specifics for add confirmation
- README truncation length
- Export format specifics
- Sidebar section collapse/expand behavior

### Deferred Ideas (OUT OF SCOPE)
None
</user_constraints>

## Standard Stack

### Core (already in project)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 16.1.6 | App Router, API routes, SSR | Already the app framework |
| React | 19.2.3 | UI rendering | Already installed |
| Prisma | 7.4.1 | ORM, migrations, SQLite | Already the data layer |
| Tailwind CSS | 4.2.1 | Styling | Already the styling approach |
| lucide-react | 0.575.0 | Icons | Already the icon library |
| react-markdown | 10.1.0 | Markdown rendering | Already installed for README viewer |
| remark-gfm | 4.0.1 | GFM markdown support | Already installed |
| rehype-sanitize | 6.0.0 | HTML sanitization | Already installed |

### New Dependencies
| Library | Version | Purpose | Why |
|---------|---------|---------|-----|
| @dnd-kit/core | ^6 | Drag-and-drop primitives | Modern, 12KB gzipped, accessible, 60fps; best fit for sortable lists |
| @dnd-kit/sortable | ^10 | Sortable list presets | Pairs with @dnd-kit/core for reorder use cases |
| @dnd-kit/utilities | ^3 | CSS transform utilities | Helper for dnd-kit transform styles |
| react-resizable-panels | ^2 | Resizable split pane | Used by shadcn/ui, built by bvaughn (React core team), accessible, lightweight |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| @dnd-kit | @hello-pangea/dnd | hello-pangea is simpler API but heavier bundle, less flexible for grid layouts |
| @dnd-kit | react-dnd | More flexible but more boilerplate, larger API surface |
| react-resizable-panels | CSS resize property | No keyboard accessibility, no collapse/snap behavior |

**Installation:**
```bash
npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities react-resizable-panels
```

## Architecture Patterns

### Recommended Project Structure
```
prisma/
  schema.prisma              # Add Project + ProjectRepo models
  migrations/                # New migration for project tables

src/app/
  api/projects/
    route.ts                 # GET (list), POST (create)
    [id]/
      route.ts               # GET (detail), PATCH (update), DELETE
      repos/
        route.ts             # POST (add repo), DELETE (remove repo)
        [repoId]/
          route.ts           # PATCH (update status/notes/order)
        reorder/
          route.ts           # PATCH (bulk reorder)
      export/
        route.ts             # GET (export as MD/JSON)
  (dashboard)/
    projects/
      page.tsx               # Server component: fetch projects, render client
      projects-client.tsx    # Client: card grid, create modal
      [id]/
        page.tsx             # Server component: fetch project+repos
        project-detail-client.tsx  # Client: split view, repo cards, notes

src/components/
  projects/
    project-card.tsx         # Card for project list page
    project-repo-card.tsx    # Card for repo within a project (status, notes, multi-project badge)
    add-to-project-button.tsx    # Two-step dropdown (project picker -> status picker)
    project-notes-editor.tsx     # Inline expand markdown editor
    project-status-badge.tsx     # Status tag component
    tech-stack-bar.tsx           # Auto-derived tech stack summary
    create-project-modal.tsx     # Modal for new project (name + description)
    export-project-dialog.tsx    # Export format picker
  layout/
    sidebar.tsx              # Modified: add Projects section
```

### Pattern 1: Prisma Data Model
**What:** New Project and ProjectRepo models following existing Collection/RepoCollection pattern but with richer join table
**When to use:** This is the foundation -- must be done first

```prisma
model Project {
  id          String       @id @default(cuid())
  name        String
  description String?
  isPinned    Boolean      @default(false)
  isArchived  Boolean      @default(false)
  sortOrder   Int          @default(0)
  userId      String
  user        User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  projectRepos ProjectRepo[]
  createdAt   DateTime     @default(now())
  updatedAt   DateTime     @updatedAt

  @@unique([name, userId])
}

model ProjectRepo {
  id        String  @id @default(cuid())
  projectId String
  repoId    String
  status    String  // "using" | "evaluating" | "planned" | "deprecated"
  notes     String?
  sortOrder Int     @default(0)
  project   Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  repo      Repo    @relation(fields: [repoId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([projectId, repoId])
}
```

Also add to User model:
```prisma
projects    Project[]
```

And to Repo model:
```prisma
projectRepos ProjectRepo[]
```

### Pattern 2: API Route Pattern (follow existing collections pattern)
**What:** RESTful API routes with auth check, Prisma queries, error handling
**When to use:** All project API endpoints

```typescript
// Example: GET /api/projects
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth, SessionWithToken } from "@/lib/auth";

export async function GET(_request: NextRequest) {
  const session = (await auth()) as SessionWithToken;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const projects = await prisma.project.findMany({
    where: { userId: session.user.id },
    include: {
      _count: { select: { projectRepos: true } },
      projectRepos: {
        include: {
          repo: { select: { name: true, language: true } },
        },
        take: 3, // For preview on card
        orderBy: { sortOrder: "asc" },
      },
    },
    orderBy: [
      { isPinned: "desc" },
      { sortOrder: "asc" },
      { updatedAt: "desc" },
    ],
  });

  return NextResponse.json(projects);
}
```

### Pattern 3: Two-Step Dropdown Add Flow
**What:** "Add to Project" button shows project list, then status picker
**When to use:** Dashboard, trending page, scout suggestions, project detail page

```typescript
// State machine for the two-step flow:
// Step 1: Show project list (with "+ New Project" at bottom)
// Step 2: User picks project -> show status picker (Using/Evaluating/Planned/Deprecated)
// On status pick: POST to API, show green flash animation, close dropdown

type AddStep = "pick-project" | "pick-status";
const [step, setStep] = useState<AddStep>("pick-project");
const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
```

### Pattern 4: Split View with Resizable Panels
**What:** Project repo list on left, GitHubViewerPane on right
**When to use:** Project detail page when a repo card is clicked

```typescript
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";

// Inside project detail:
<PanelGroup direction="horizontal">
  <Panel defaultSize={45} minSize={30}>
    {/* Project repo list */}
  </Panel>
  <PanelResizeHandle className="w-1.5 bg-[#ff2d95]/10 hover:bg-[#ff2d95]/30 transition-colors" />
  <Panel defaultSize={55} minSize={35}>
    {/* GitHubViewerPane (inline, not overlay) */}
  </Panel>
</PanelGroup>
```

Note: The existing GitHubViewerPane renders as a slide-over overlay. For the project split view, we need to either create a variant that renders inline (no backdrop, no fixed positioning) or refactor the existing component to accept a `mode` prop ("overlay" | "inline").

### Pattern 5: Drag-and-Drop Reordering
**What:** Sortable lists for both sidebar projects and repos within a project
**When to use:** Sidebar project list, project detail repo grid

```typescript
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

function SortableItem({ id, children }: { id: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      {children}
    </div>
  );
}
```

### Pattern 6: Tech Stack Auto-Derivation
**What:** Aggregate languages and topics from all repos in a project
**When to use:** Project header display

```typescript
// Derive from repo data already available (language field + topics from GitHub info)
function deriveTechStack(repos: ProjectRepoWithDetails[]): string[] {
  const languageCounts = new Map<string, number>();
  for (const { repo } of repos) {
    if (repo.language) {
      languageCounts.set(repo.language, (languageCounts.get(repo.language) || 0) + 1);
    }
  }
  // Sort by frequency, return top N
  return Array.from(languageCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([lang]) => lang);
}
// For topics: need to fetch from GitHub API or store in DB
// Repo model doesn't currently store topics -- they come from GitHubInfo (live API fetch)
// Options: (a) store topics on Repo model, (b) derive only from language field
// Recommendation: store topics as JSON field on Repo for offline access
```

### Anti-Patterns to Avoid
- **Sharing data model with Collections:** Projects are explicitly separate. Don't try to extend the Collection model -- create new models.
- **N+1 queries for multi-project badges:** When rendering "In N projects" badges, fetch all project memberships for the repos in one query, not one query per repo.
- **Storing sort order as array:** Use an integer `sortOrder` field on each record for efficient reordering, not a JSON array on the parent.
- **Full-page overlay for split view:** The split view should be inline within the project detail page, not a full-screen overlay like the current GitHubViewerPane.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Drag-and-drop reordering | Custom mouse/touch event handlers | @dnd-kit/sortable | Accessibility (keyboard), touch support, smooth animations, edge cases (scroll containers, RTL) |
| Resizable split panes | Custom resize divider with pointer events | react-resizable-panels | Keyboard accessibility, collapse behavior, layout persistence, min/max constraints |
| Markdown rendering | Custom parser or textarea preview | react-markdown (already installed) | XSS safety, GFM support, extensibility |
| Undo toast | Custom undo state management | Extend existing toast system with action callback | Toast system already supports `action.onClick`; use it for undo |

**Key insight:** The existing toast system already supports `action: { label: string, onClick: () => void }` which is exactly what's needed for "Undo" on repo removal. No new undo infrastructure needed.

## Common Pitfalls

### Pitfall 1: Sort Order Gaps After Reordering
**What goes wrong:** After many drag-and-drop operations, sort order integers can have large gaps or collisions
**Why it happens:** Naive implementations just swap two values instead of recalculating
**How to avoid:** On reorder, send the full ordered list of IDs to the API; API assigns sequential integers (0, 1, 2, ...) in a single transaction
**Warning signs:** Items appearing in wrong order after multiple reorders

### Pitfall 2: Stale Data After Cross-Page Mutations
**What goes wrong:** Adding a repo to a project from the dashboard doesn't reflect when navigating to the project page
**Why it happens:** Next.js App Router caches server components; client state is separate per page
**How to avoid:** Use `router.refresh()` on the project detail page (or use client-side state management). For the add flow, optimistically update the dropdown state.
**Warning signs:** "Already added" indicators not appearing, repo counts wrong

### Pitfall 3: GitHubViewerPane Assumes Overlay Mode
**What goes wrong:** Reusing GitHubViewerPane in split view causes body scroll lock, full-screen backdrop, fixed positioning
**Why it happens:** Current component is designed as a slide-over panel with hardcoded overlay behavior
**How to avoid:** Refactor GitHubViewerPane to accept a `mode` prop, or create an `InlineGitHubViewer` wrapper that strips overlay behavior and renders content only
**Warning signs:** Page becomes unscrollable, backdrop covers project list

### Pitfall 4: Missing Topics Data for Tech Stack
**What goes wrong:** Tech stack bar shows only languages, no framework/tool names
**Why it happens:** Repo model stores `language` (single string) but not `topics` (array from GitHub)
**How to avoid:** Either add a `topics` JSON field to Repo model (populated during import/sync) or accept that tech stack only shows languages initially. Recommendation: add topics field to Repo.
**Warning signs:** Tech stack reads "TypeScript, Python" instead of "TypeScript, React, Next.js, Python, FastAPI"

### Pitfall 5: Bulk Add Performance
**What goes wrong:** Adding 20 repos at once causes 20 sequential API calls
**Why it happens:** Naive implementation calls POST for each repo
**How to avoid:** Create a bulk endpoint that accepts an array of `{ repoId, status }` and uses `prisma.projectRepo.createMany()` in a single transaction
**Warning signs:** UI freezes, multiple spinners, partial failures

### Pitfall 6: Sidebar Expandable Section Performance
**What goes wrong:** Sidebar re-renders on every route change, causing project list flash
**Why it happens:** Projects section fetches data on mount
**How to avoid:** Fetch project list at layout level and pass via context, or use SWR/client cache
**Warning signs:** Sidebar flickers, project counts temporarily wrong

## Code Examples

### Status Tag Component
```typescript
const STATUS_CONFIG = {
  using:       { emoji: "\uD83D\uDFE2", label: "Using",       color: "#39ff14" },
  evaluating:  { emoji: "\uD83D\uDFE1", label: "Evaluating",  color: "#f0c000" },
  planned:     { emoji: "\uD83D\uDD35", label: "Planned",     color: "#00f0ff" },
  deprecated:  { emoji: "\uD83D\uDD34", label: "Deprecated",  color: "#ff2d55" },
} as const;

type RepoStatus = keyof typeof STATUS_CONFIG;

function StatusBadge({ status }: { status: RepoStatus }) {
  const config = STATUS_CONFIG[status];
  return (
    <span
      className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border"
      style={{
        borderColor: `${config.color}40`,
        backgroundColor: `${config.color}15`,
        color: config.color,
      }}
    >
      {config.emoji} {config.label}
    </span>
  );
}
```

### Export as Markdown
```typescript
function exportAsMarkdown(project: ProjectData, repos: ProjectRepoData[]): string {
  const lines = [
    `# ${project.name}`,
    "",
    project.description || "",
    "",
    `## Tech Stack`,
    repos.map(r => r.repo.language).filter(Boolean).join(" - "),
    "",
    `## Repositories (${repos.length})`,
    "",
  ];

  for (const { repo, status, notes } of repos) {
    const config = STATUS_CONFIG[status as RepoStatus];
    lines.push(`### ${config.emoji} ${repo.fullName}`);
    lines.push(`- **Status:** ${config.label}`);
    lines.push(`- **Stars:** ${repo.stargazersCount} | **Language:** ${repo.language || "N/A"}`);
    lines.push(`- **URL:** ${repo.url}`);
    if (notes) {
      lines.push(`- **Notes:** ${notes}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}
```

### Inline Green Flash Animation (CSS)
```css
@keyframes addFlash {
  0% { background-color: rgba(57, 255, 20, 0.3); }
  100% { background-color: transparent; }
}

.add-flash {
  animation: addFlash 1s ease-out;
}
```

### Sidebar Projects Section Pattern
```typescript
// Follow the existing navItems pattern but with dynamic expandable section
// Insert between "Tags" and "Compare" in the sidebar nav

// Sidebar data fetched via lightweight API call or layout-level prop
// Show: icon, "Projects" label, expand chevron
// Expanded: list of projects with repo counts, drag handles for reorder
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| react-beautiful-dnd | @dnd-kit or @hello-pangea/dnd | 2023 (rbd deprecated) | Must use maintained fork or dnd-kit |
| CSS resize property | react-resizable-panels | 2023+ | Accessible, persistent layouts |
| Inline textarea for markdown | react-markdown for render + textarea for edit | Ongoing | Better UX with preview/edit toggle |
| Prisma createMany not on SQLite | Prisma 5+ supports createMany on SQLite | 2023 | Can use bulk operations for bulk add |

## Open Questions

1. **Topics storage on Repo model**
   - What we know: Repo model has `language: String?` but no topics field. Topics come from live GitHub API calls in GitHubViewerPane.
   - What's unclear: Should we add a `topics: String?` (JSON) field to Repo and populate it during import/sync?
   - Recommendation: Yes, add it. Tech stack summary is much more useful with topics. Populate during the existing import/sync flow. Low risk migration.

2. **GitHubViewerPane refactor scope**
   - What we know: Current component is a fixed-position slide-over overlay. Split view needs inline rendering.
   - What's unclear: Refactor existing component with mode prop vs. create a new inline wrapper?
   - Recommendation: Create a new `InlineGitHubViewer` that wraps the tab content (README, Code, etc.) without the overlay chrome. Less risk than refactoring the existing component.

3. **Sidebar data fetching strategy**
   - What we know: Current sidebar is a static nav list with no dynamic data.
   - What's unclear: How to load project list in sidebar without layout-level data fetching impacting all pages.
   - Recommendation: Use a client-side fetch in the sidebar component with SWR-like caching (or simple useState + useEffect with a shared context). Keeps it isolated.

## Sources

### Primary (HIGH confidence)
- Codebase analysis: prisma/schema.prisma, src/app/api/collections/*, src/components/collections/*, src/components/github-viewer/*, src/components/layout/sidebar.tsx, src/components/ui/toast.tsx, package.json
- Existing patterns in codebase provide the strongest guidance for implementation

### Secondary (MEDIUM confidence)
- [dnd-kit](https://github.com/clauderic/dnd-kit) - Modern drag-and-drop for React, 12KB core
- [react-resizable-panels](https://github.com/bvaughn/react-resizable-panels) - Split pane library by bvaughn
- [hello-pangea/dnd](https://github.com/hello-pangea/dnd) - Maintained fork of react-beautiful-dnd

### Tertiary (LOW confidence)
- None -- all recommendations based on codebase analysis and verified library documentation

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Existing codebase dictates most of the stack; only two new libraries needed
- Architecture: HIGH - Clear precedent from Collections pattern; data model is straightforward extension
- Pitfalls: HIGH - Based on direct analysis of existing code (GitHubViewerPane overlay, missing topics, toast undo support)
- New libraries (dnd-kit, resizable-panels): MEDIUM - Well-documented and widely used, but not yet in this codebase

**Research date:** 2026-03-16
**Valid until:** 2026-04-16 (stable domain, slow-moving dependencies)
