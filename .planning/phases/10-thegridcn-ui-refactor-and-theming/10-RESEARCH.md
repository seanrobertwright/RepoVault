# Phase 10: TheGridCN UI Refactor and Theming - Research

**Researched:** 2026-03-23
**Domain:** UI component library migration (TheGridCN / shadcn/ui), multi-theme system, sidebar navigation
**Confidence:** HIGH

<user_constraints>

## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Theme System
- Ship all color themes TheGridCN offers -- full palette available to users
- Default theme: TheGridCN's default (not the current cyberpunk/neon)
- Theme switcher: quick-access color dots in the sidebar AND full options in a settings area
- Theme persistence: Claude's discretion (localStorage vs database vs cookie)

#### Navigation & Layout
- App already uses a sidebar -- upgrade it to TheGridCN's sidebar component
- Sidebar must be collapsible to icon-only mode (expand on hover or click)
- Mobile: slide-out drawer (hamburger menu triggers sidebar from left)
- Keep existing page structure: dashboard, trending, projects, scout, all-repos

#### Viewer Pane
- Replace current slide-in viewer with TheGridCN's Sheet/Drawer component
- Restyle internal viewer components (tabs, file tree, content) with TheGridCN tokens

#### Component Migration
- Repo cards: Claude's discretion on full replacement vs restyle (evaluate based on current RepoCard complexity)
- Card glow effect: theme-aware -- glow color follows the active theme's accent color (not fixed cyan)
- Form elements (inputs, buttons, dropdowns): Claude's discretion on migration scope (effort vs impact)
- All modals/dialogs: replace with TheGridCN Dialog/AlertDialog components -- no exceptions
- Installation: use TheGridCN CLI/registry for component installation

#### My Repos Filter
- "My Repos" = repos where the authenticated user is the GitHub owner
- The app auto-pulls owned repos from GitHub (researcher to verify if this data source already exists)
- Add "My Repos" as the leftmost filter chip using the existing dashboard filter pattern
- Default: "All" is active on dashboard load -- user clicks "My Repos" to filter
- Empty state: "You don't own any repos yet." (no hide, no CTA to add repos)

### Claude's Discretion
- Theme persistence mechanism (localStorage, database, or cookie)
- Card migration strategy (full TheGridCN Card replacement vs restyle existing RepoCard)
- Form element migration scope (all pages vs main pages only)
- Exact sidebar collapse/expand behavior (hover vs click)
- Loading skeleton and error state styling

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope

</user_constraints>

## Summary

TheGridCN is a Tron-inspired theme and component library built on top of shadcn/ui, offering 55+ styled components with 6 selectable color themes (Tron/cyan, Ares/red, Clu/orange, Athena/gold, Aphrodite/pink, Poseidon/blue). It uses the shadcn/ui registry system for component installation and ships a ThemeProvider with localStorage-based persistence, data-theme attribute switching, and ready-made ThemeSwitcher components (full, compact color dots, dropdown variants).

The current app is a Next.js 16.1 / React 19 / Tailwind v4 project with a fully custom cyberpunk UI -- hardcoded hex colors (#00f0ff cyan, #ff2d95 pink, #b44dff purple) throughout all components. There is no existing shadcn/ui installation (no `components.json`). The sidebar, dialogs, viewer pane, and cards are all hand-built with inline Tailwind classes. The migration requires: (1) bootstrapping shadcn/ui + TheGridCN registry, (2) installing TheGridCN components, (3) replacing/restyling each UI layer, and (4) replacing hardcoded colors with CSS variable tokens.

The "My Repos" filter is straightforward: the app already has an `/api/import/owned` endpoint that fetches user-owned repos with `source: "own"`. The dashboard already has a filter chip system. Adding a "My Repos" chip that filters by `source === "own"` is a small addition to existing patterns.

**Primary recommendation:** Bootstrap shadcn/ui with TheGridCN registry first, install all needed components (sidebar, sheet, dialog, card, button, etc.), then migrate layer-by-layer: globals.css theme variables -> layout/sidebar -> viewer pane -> cards -> dialogs/modals -> form elements -> "My Repos" filter.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| shadcn/ui | latest | Component primitives (CLI + registry) | Foundation that TheGridCN extends |
| TheGridCN | latest | Themed component library (via registry) | User-decided component library |
| @radix-ui/react-dialog | latest | Dialog/Sheet primitives | Required dependency for Dialog, Sheet, Sidebar |
| @radix-ui/react-slot | latest | Component composition | Required by Button, Sidebar |
| class-variance-authority | latest | Variant styling | Required by shadcn Button, Sidebar |
| clsx + tailwind-merge (via cn util) | latest | Class name merging | Standard shadcn utility pattern |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| lucide-react | ^0.575.0 | Icons | Already installed, used by TheGridCN components |
| @radix-ui/react-tooltip | latest | Tooltips | Sidebar collapsed state tooltips |
| @radix-ui/react-separator | latest | Visual separators | Sidebar section dividers |

### Already Installed (No Action Needed)
| Library | Version | Purpose |
|---------|---------|---------|
| lucide-react | ^0.575.0 | Icons (already used across app) |
| @radix-ui/react-visually-hidden | ^1.2.4 | Accessibility |
| react-resizable-panels | ^4.7.3 | Panel layouts |
| @dnd-kit/* | various | Sidebar project drag-and-drop |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| TheGridCN themes | Custom CSS variables | User decided TheGridCN -- not an alternative |
| shadcn Sheet | Keep custom viewer pane | User decided Sheet replacement -- locked |

**Installation:**
```bash
# 1. Initialize shadcn/ui (creates components.json, cn utility)
npx shadcn@latest init

# 2. Install base shadcn components needed by TheGridCN
npx shadcn@latest add button input separator skeleton tooltip

# 3. Install TheGridCN components via registry
npx shadcn@latest add "https://thegridcn.com/r/sidebar.json"
npx shadcn@latest add "https://thegridcn.com/r/sheet.json"
npx shadcn@latest add "https://thegridcn.com/r/dialog.json"
npx shadcn@latest add "https://thegridcn.com/r/card.json"
npx shadcn@latest add "https://thegridcn.com/r/tabs.json"
npx shadcn@latest add "https://thegridcn.com/r/badge.json"
npx shadcn@latest add "https://thegridcn.com/r/dropdown-menu.json"
npx shadcn@latest add "https://thegridcn.com/r/alert-dialog.json"
npx shadcn@latest add "https://thegridcn.com/r/select.json"
npx shadcn@latest add "https://thegridcn.com/r/progress.json"
npx shadcn@latest add "https://thegridcn.com/r/scroll-area.json"
```

## Architecture Patterns

### Recommended Project Structure
```
src/
  components/
    ui/               # shadcn/TheGridCN primitives (auto-generated by CLI)
      sidebar.tsx     # TheGridCN sidebar
      sheet.tsx       # TheGridCN sheet (for viewer pane)
      dialog.tsx      # TheGridCN dialog
      card.tsx        # TheGridCN card
      button.tsx      # TheGridCN button
      ...
    theme/            # Theme provider and switcher (from TheGridCN source)
      theme-provider.tsx
      theme-switcher.tsx
      index.ts
    layout/           # App shell, sidebar implementation
      app-shell.tsx   # Wraps SidebarProvider + main content
      app-sidebar.tsx # New sidebar using TheGridCN Sidebar component
    dashboard/        # Existing dashboard components (restyled)
    github-viewer/    # Viewer pane (restyled with Sheet)
  lib/
    utils.ts          # cn() utility (created by shadcn init)
  app/
    globals.css       # TheGridCN theme variables + existing custom styles
    layout.tsx        # Wraps ThemeProvider
```

### Pattern 1: TheGridCN Theme Provider Integration
**What:** Wrap the app with TheGridCN's ThemeProvider, which manages theme state via data-theme attribute on the HTML element
**When to use:** Root layout -- wraps entire app

```typescript
// src/app/layout.tsx
import { ThemeProvider } from "@/components/theme";

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider defaultTheme="tron">
          <AuthSessionProvider>
            <QueryProvider>
              {children}
            </QueryProvider>
          </AuthSessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
```

### Pattern 2: Sidebar with SidebarProvider
**What:** The shadcn Sidebar requires a SidebarProvider wrapping both the sidebar and main content
**When to use:** App shell layout

```typescript
// src/components/layout/app-shell.tsx
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "./app-sidebar";

export function AppShell({ children }) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <main className="flex-1 overflow-auto">
        <div className="sticky top-0 z-30 flex items-center gap-4 px-6 py-2 border-b border-sidebar-border bg-background/80 backdrop-blur-sm">
          <SidebarTrigger />
          {/* SearchBar, notifications, etc. */}
        </div>
        <div className="p-6 lg:p-8">{children}</div>
      </main>
    </SidebarProvider>
  );
}
```

### Pattern 3: Sheet-based Viewer Pane
**What:** Replace custom slide-in viewer with shadcn Sheet component
**When to use:** GitHubViewerPane replacement

```typescript
// Controlled Sheet pattern
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

<Sheet open={!!selectedRepo} onOpenChange={(open) => !open && handleViewerClose()}>
  <SheetContent side="right" className="w-full md:w-[680px] lg:w-[780px] xl:w-[860px] sm:max-w-none">
    <SheetHeader>
      <SheetTitle>{selectedRepo?.name}</SheetTitle>
    </SheetHeader>
    {/* Viewer content */}
  </SheetContent>
</Sheet>
```

### Pattern 4: Theme-Aware Glow Effect
**What:** Card glow colors follow the active theme's accent using CSS variables
**When to use:** RepoCard border/shadow effects

```css
/* In globals.css, each theme sets --glow and --glow-muted */
.neon-card {
  border: 1px solid hsl(var(--border));
  transition: border-color 0.3s ease, box-shadow 0.3s ease;
}
.neon-card:hover {
  border-color: hsl(var(--primary));
  box-shadow: var(--glow);
}
```

### Pattern 5: Token-Based Color References
**What:** Replace all hardcoded hex colors with CSS variable tokens
**When to use:** Every component during migration

```typescript
// BEFORE (hardcoded):
className="text-[#00f0ff] bg-[#0a0a14] border-[#ff2d95]/20"

// AFTER (tokens):
className="text-primary bg-background border-border"
```

### Anti-Patterns to Avoid
- **Mixing hardcoded hex with CSS variable tokens:** Once TheGridCN is set up, ALL color references must use tokens. Any remaining hardcoded hex will not respond to theme changes.
- **Wrapping Sheet inside the viewer component:** The Sheet must be controlled from the parent page component, not self-contained with its own portal.
- **Importing TheGridCN's custom fonts without checking:** TheGridCN uses Orbitron and Rajdhani fonts. The app currently uses Geist. Decide whether to adopt TheGridCN fonts or keep Geist.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Theme switching | Custom context + CSS variable toggling | TheGridCN ThemeProvider + ThemeSwitcher | Handles localStorage, hydration mismatch prevention, data-theme DOM updates |
| Sidebar with collapse | Custom sidebar with manual state | shadcn Sidebar component via TheGridCN | Handles icon-only mode, mobile Sheet drawer, keyboard shortcuts (Ctrl+B), cookie persistence |
| Slide-in panels | Custom fixed div with translate animation | shadcn Sheet component | Handles focus trapping, scroll locking, overlay, escape key, animations |
| Dialogs/modals | createPortal + manual event handling | shadcn Dialog/AlertDialog | Handles accessibility (ARIA), focus trapping, scroll locking, overlay click |
| Class merging | Template literals with conditional classes | `cn()` utility from shadcn | Handles Tailwind class conflicts, proper merge order |

**Key insight:** The current app has 3 hand-rolled modal/dialog implementations (ConfirmDialog, CreateProjectModal, CreateCollectionModal) plus 1 hand-rolled viewer pane, all using createPortal with manual event handling. shadcn's Sheet and Dialog handle focus trapping, scroll lock, ARIA attributes, and animations correctly out of the box.

## Common Pitfalls

### Pitfall 1: Hydration Mismatch with Theme Provider
**What goes wrong:** Server renders with one theme, client hydrates with a different theme from localStorage, causing React hydration errors.
**Why it happens:** localStorage is not available during SSR.
**How to avoid:** TheGridCN's ThemeProvider already handles this by initializing with defaults that match server rendering, then syncing from localStorage in a useEffect. Use `suppressHydrationWarning` on the `<html>` element.
**Warning signs:** Console errors about "Text content does not match" or "Hydration failed."

### Pitfall 2: Incomplete Color Token Migration
**What goes wrong:** Some components still use hardcoded hex colors (#00f0ff, #ff2d95, etc.) after migration, causing visual inconsistency when theme changes.
**Why it happens:** The app has hundreds of hardcoded color references spread across 50+ files.
**How to avoid:** Systematic file-by-file migration with grep verification. Search for remaining hex patterns after each batch.
**Warning signs:** Elements that don't change color when switching themes.

### Pitfall 3: Tailwind v4 @theme Inline Conflict
**What goes wrong:** TheGridCN's globals.css defines its own `@theme inline` block which may conflict with the app's existing `@theme inline` block.
**Why it happens:** Tailwind v4 uses `@theme inline` to register custom CSS properties as Tailwind utilities. Two blocks can conflict.
**How to avoid:** Merge both `@theme inline` blocks into one, combining TheGridCN's token definitions with any app-specific tokens that need to remain (like `--font-sans`, `--font-mono`).
**Warning signs:** Tailwind utility classes not applying, missing color utilities.

### Pitfall 4: Sidebar Provider Scope
**What goes wrong:** SidebarProvider must wrap both the Sidebar and the main content area. If scoped too narrowly, the SidebarTrigger in the top bar cannot communicate with the Sidebar.
**Why it happens:** Misunderstanding the composable provider pattern.
**How to avoid:** Place SidebarProvider in AppShell, wrapping both `<AppSidebar />` and `<main>`.
**Warning signs:** SidebarTrigger click does nothing, console errors about missing context.

### Pitfall 5: Sheet Width Override
**What goes wrong:** shadcn Sheet defaults to `sm:max-w-xl` which is too narrow for the viewer pane (currently 680-860px).
**Why it happens:** Default Sheet styles are designed for small side panels.
**How to avoid:** Override with `className="w-full md:w-[680px] lg:w-[780px] xl:w-[860px] sm:max-w-none"` on SheetContent.
**Warning signs:** Viewer pane appears too narrow or has unexpected max-width.

### Pitfall 6: DnD Kit Interaction with Sidebar Component
**What goes wrong:** The current sidebar uses @dnd-kit for project reordering. The new shadcn Sidebar component has its own internal structure (SidebarMenu, SidebarMenuItem) that may conflict with DnD wrappers.
**Why it happens:** DnD Kit requires ref forwarding and specific DOM structure.
**How to avoid:** Keep the DnD context within a SidebarGroup, wrapping SortableContext around the project list items. Test drag-and-drop after migration.
**Warning signs:** Drag handles not appearing, items not draggable, visual glitches during drag.

### Pitfall 7: Code View Theme Preservation
**What goes wrong:** The Shiki synthwave-84 code highlighting theme gets overridden by TheGridCN's color tokens.
**Why it happens:** TheGridCN may override generic code/pre element styling.
**How to avoid:** The code-view components (Shiki) should be explicitly excluded from token migration. Keep their existing inline styles. User decision: "Code-view Shiki synthwave-84 theme stays as-is."
**Warning signs:** Code blocks losing syntax highlighting colors.

## Code Examples

### TheGridCN Theme CSS Variables Structure
```css
/* Source: TheGridCN globals.css (GitHub repo) */
/* Each theme defines these variables in oklch() color space */
[data-theme="tron"] {
  --background: oklch(0.12 0.02 260);
  --foreground: oklch(0.95 0.02 260);
  --primary: oklch(0.75 0.18 195);       /* Cyan */
  --primary-foreground: oklch(0.15 0.04 195);
  --secondary: oklch(0.2 0.04 260);
  --accent: oklch(0.25 0.06 195);
  --border: oklch(0.3 0.08 195);
  --glow: 0 0 20px oklch(0.75 0.18 195 / 0.4);
  --glow-muted: 0 0 10px oklch(0.75 0.18 195 / 0.2);
  /* ... sidebar, chart, ring, input, card, popover, muted, destructive */
}

[data-theme="ares"] {
  --primary: oklch(0.6 0.25 25);         /* Red */
  --glow: 0 0 20px oklch(0.6 0.25 25 / 0.4);
  /* ... */
}
```

### Sidebar Component Structure
```typescript
// Source: shadcn/ui Sidebar documentation
// TheGridCN sidebar follows this exact pattern
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon" side="left" variant="sidebar">
      <SidebarHeader>
        {/* Logo */}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Dashboard">
                  <Link href="/">
                    <LayoutDashboard />
                    <span>Dashboard</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        {/* User info, theme switcher dots */}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
```

### Theme Switcher Compact (Color Dots)
```typescript
// Source: TheGridCN theme-switcher.tsx (GitHub repo)
// ThemeSwitcherCompact renders small colored dots
// Each dot: 5x5px circle, active has glow shadow + ping animation
// Uses useTheme() hook to get/set current theme
import { ThemeSwitcherCompact } from "@/components/theme";

// Place in SidebarFooter for quick access
<SidebarFooter>
  <div className="flex items-center gap-1.5 px-3 py-2">
    <ThemeSwitcherCompact />
  </div>
</SidebarFooter>
```

### "My Repos" Filter Addition
```typescript
// The dashboard already has source-based filtering via FilterChip
// Owned repos have source: "own" in the database
// Add a new filter type or special chip for "My Repos"

// In dashboard-client.tsx filteredRepos logic:
if (showMyRepos) {
  result = result.filter((r) => r.source === "own");
}
```

## Existing Codebase Findings

### Current Hardcoded Colors (Must Migrate)
The app uses these hardcoded colors extensively:
- `#0a0a14` -- background (appears in 10+ files)
- `#12121f` -- background-secondary (sidebar, panels)
- `#16162a` -- card background
- `#e0e0ff` -- foreground text
- `#8888aa` -- muted text
- `#00f0ff` -- cyan accent (primary interactive color)
- `#ff2d95` -- pink accent (borders, branding)
- `#b44dff` -- purple accent
- `#39ff14` -- green accent
- `#ff6e27` -- orange accent

These map to TheGridCN token equivalents:
| Hardcoded | TheGridCN Token |
|-----------|----------------|
| `#0a0a14` | `var(--background)` / `bg-background` |
| `#12121f` | `var(--secondary)` / `bg-secondary` |
| `#16162a` | `var(--card)` / `bg-card` |
| `#e0e0ff` | `var(--foreground)` / `text-foreground` |
| `#8888aa` | `var(--muted-foreground)` / `text-muted-foreground` |
| `#00f0ff` | `var(--primary)` / `text-primary` |
| `#ff2d95` | `var(--accent)` or `var(--destructive)` |
| `#b44dff` | `var(--ring)` or `var(--chart-2)` |

### Current Modals/Dialogs (Must Replace)
1. **ConfirmDialog** (`src/components/ui/confirm-dialog.tsx`) -- uses createPortal, manual event handling
2. **CreateProjectModal** (`src/components/projects/create-project-modal.tsx`) -- custom portal modal
3. **CreateCollectionModal** (`src/components/collections/create-collection-modal.tsx`) -- custom portal modal
4. **KeyboardShortcutsModal** (`src/components/layout/keyboard-shortcuts-modal.tsx`) -- likely custom modal

### Current Viewer Pane (Must Replace with Sheet)
- `GitHubViewerPane` (`src/components/github-viewer/GitHubViewerPane.tsx`) -- custom fixed div, translate-x animation, manual scroll lock, manual escape handler
- Currently 860px max width on XL screens
- Has 7 tabs: README, Code, Issues, PRs, Commits, Management, About
- Internal tab components should be restyled but not structurally changed

### "My Repos" Data Source (Already Exists)
- **API endpoint:** `POST /api/import/owned` -- fetches user's owned repos from GitHub
- **GitHub function:** `fetchOwnedRepos()` in `src/lib/github.ts` -- calls `GET /user/repos?type=owner`
- **Database field:** `source` column on Repo model, set to `"own"` for owned repos
- **Schema note:** Prisma schema comment says `"star" | "fork" | "manual"` but code also uses `"own"` and `"both"`
- **RepoCardData.source** already includes the source field, so filtering in the UI is trivial

### Current Sidebar (Must Upgrade)
- Custom implementation in `src/components/layout/sidebar.tsx` (451 lines)
- Already has collapse/expand functionality
- Has DnD Kit project reordering (must preserve)
- Has user session display with avatar
- Has nav items: Dashboard, AI Scout, Trending, Collections, Tags, Projects (with expandable list), Compare, All Repos, Settings

### Current Filter System
- `FilterChips` component in `src/components/dashboard/filter-chips.tsx`
- Supports types: language, source, tag, collection
- Dashboard filtering logic in `dashboard-client.tsx` handles source, language, tag filters
- "My Repos" can use the existing `source` filter type with label `"own"`

## Discretion Recommendations

### Theme Persistence: Use localStorage
**Recommendation:** localStorage (matching TheGridCN's built-in approach)
**Rationale:** TheGridCN's ThemeProvider already uses localStorage with keys `"project-ares-theme"` and `"project-ares-theme-intensity"`. Reusing this pattern means zero custom persistence code. Database storage adds unnecessary API calls for a UI preference. Cookie would work but adds complexity for no benefit since this is a client-rendered preference.

### Card Migration: Restyle Existing RepoCard (Don't Replace)
**Recommendation:** Restyle the existing RepoCard with TheGridCN tokens rather than replacing with TheGridCN's Card primitive.
**Rationale:** RepoCard has significant domain logic (source badges, thumbnail backgrounds, tag rendering, time formatting, hover states) totaling 192 lines. TheGridCN's Card is a simple container (Card, CardHeader, CardContent, CardFooter). Replacing would mean re-implementing all the domain logic inside a new structure. Instead, swap hardcoded hex colors for CSS variable tokens, and make the glow effect use `var(--glow)` / `var(--primary)` for theme-awareness.

### Form Element Migration: Main Pages First
**Recommendation:** Migrate form elements on dashboard, settings, and modal forms. Skip deeply nested form elements (e.g., management tab inputs) for this phase.
**Rationale:** The highest-impact form elements are in the sidebar (search), dashboard (search bar, import button), settings page, and create/edit modals. These are the most visible. Internal viewer tab inputs are lower priority and can be migrated incrementally.

### Sidebar Collapse: Click to Toggle (Not Hover)
**Recommendation:** Use click-to-toggle with the shadcn SidebarRail component.
**Rationale:** shadcn's Sidebar component with `collapsible="icon"` supports click-based toggle via SidebarTrigger button and SidebarRail (a thin clickable rail on the sidebar edge). Hover-to-expand is not natively supported and would require custom logic that may conflict with mobile behavior. The SidebarRail provides an intuitive click target along the sidebar edge.

### Fonts: Keep Geist, Skip TheGridCN Fonts
**Recommendation:** Keep the current Geist Sans and Geist Mono fonts. Do not adopt TheGridCN's Orbitron/Rajdhani.
**Rationale:** TheGridCN's display font (Orbitron) is very sci-fi specific and would clash with a multi-theme system where themes range from cyan to gold to pink. Geist is neutral and works with any color theme. Override TheGridCN's `--font-display` and `--font-sans` CSS variables to point to Geist.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| shadcn/ui with tailwind.config.js | shadcn/ui with Tailwind v4 (@theme inline) | Tailwind v4 (2025) | No config file needed, CSS-native theme tokens |
| hsla() color values | oklch() color values | shadcn/ui 2024-2025 | Better perceptual uniformity, TheGridCN uses oklch() |
| Custom sidebar implementations | shadcn Sidebar component | shadcn/ui 2024 | Composable, accessible, mobile-responsive out of box |
| Manual theme CSS variable swapping | data-theme attribute + ThemeProvider | TheGridCN pattern | Clean theme switching with SSR support |

**Deprecated/outdated:**
- tailwind.config.js: Not needed in Tailwind v4. The app already uses `@theme inline` in globals.css.
- hsl() color format: TheGridCN uses oklch(). The app should adopt oklch() when setting up theme variables.

## Open Questions

1. **TheGridCN Registry URL Stability**
   - What we know: The registry serves components at `https://thegridcn.com/r/{name}.json` (verified: sidebar.json, sheet.json, dialog.json, card.json all return valid registry items)
   - What's unclear: Whether this URL is the official documented way or an undocumented endpoint. The components.json may need a `registries` entry.
   - Recommendation: Test installation with `npx shadcn@latest add "https://thegridcn.com/r/sidebar.json"` during bootstrap. If it fails, fall back to manually copying component files from the GitHub repo.

2. **TheGridCN Component Styling vs Base shadcn**
   - What we know: TheGridCN registry items at `/r/*.json` appear to serve the same component code as base shadcn/ui (verified by examining sidebar.json and card.json responses). The TheGridCN "theme" is primarily in CSS variables, not in component code.
   - What's unclear: Whether TheGridCN components have additional styling beyond base shadcn components, or if all the theming is purely CSS-driven.
   - Recommendation: Install from TheGridCN registry to get any TheGridCN-specific modifications. The CSS variables do the heavy lifting for theme appearance.

3. **localStorage Key Naming**
   - What we know: TheGridCN uses `"project-ares-theme"` as the localStorage key.
   - What's unclear: Whether we should rename this to something app-specific like `"repovault-theme"`.
   - Recommendation: Rename to `"repovault-theme"` and `"repovault-theme-intensity"` when copying the ThemeProvider to avoid conflicts if user has TheGridCN docs site open in same browser.

## Sources

### Primary (HIGH confidence)
- TheGridCN GitHub repository (https://github.com/educlopez/thegridcn-ui) -- globals.css theme structure, ThemeProvider source, ThemeSwitcher source, components.json, registry.json
- TheGridCN registry endpoint (https://thegridcn.com/r/*.json) -- verified sidebar.json, sheet.json, dialog.json, card.json serving valid shadcn registry items
- shadcn/ui official docs (https://ui.shadcn.com/docs/components/radix/sidebar) -- Sidebar component architecture, SidebarProvider pattern
- shadcn/ui official docs (https://ui.shadcn.com/docs/components/radix/sheet) -- Sheet component API and usage
- Existing codebase files -- sidebar.tsx, app-shell.tsx, repo-card.tsx, GitHubViewerPane.tsx, globals.css, dashboard-client.tsx, filter-chips.tsx, prisma schema, import/owned route

### Secondary (MEDIUM confidence)
- TheGridCN homepage (https://thegridcn.com) -- feature descriptions, component counts, theme names
- shadcn/ui Tailwind v4 docs (https://ui.shadcn.com/docs/tailwind-v4) -- v4 setup pattern
- shadcn/ui components.json docs (https://ui.shadcn.com/docs/components-json) -- registry configuration

### Tertiary (LOW confidence)
- TheGridCN registry URL pattern (`/r/{name}.json`) -- confirmed working but not officially documented. May need fallback to manual copy.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- shadcn/ui and TheGridCN registry verified, all dependencies confirmed
- Architecture: HIGH -- shadcn Sidebar/Sheet/Dialog patterns well-documented, existing codebase thoroughly analyzed
- Pitfalls: HIGH -- based on direct analysis of current codebase hardcoded colors, existing modal implementations, and TheGridCN's theme system
- "My Repos" filter: HIGH -- data source (`source: "own"`) already exists, filter system already supports source-type chips

**Research date:** 2026-03-23
**Valid until:** 2026-04-23 (30 days -- stable libraries, unlikely to change significantly)
