# Phase 13: Robust Documentation - Research

**Researched:** 2026-03-24
**Domain:** Documentation (README + in-app help modal)
**Confidence:** HIGH

## Summary

This phase has two deliverables: (1) a comprehensive README.md replacing the current 57-line boilerplate, and (2) an in-app help modal with sidebar TOC navigation. The existing codebase provides all the infrastructure needed -- `react-markdown` v10.1.0, `remark-gfm` v4.0.1, `rehype-raw`/`rehype-sanitize`, `shiki` v4.0.2, the shadcn Dialog component (Radix-based), ScrollArea, Tooltip, and the full TheGridCN theme system with 6 themes. No new dependencies are required.

The help modal should use the existing Dialog component with custom sizing overrides (~70% width, ~80% height). Help content should be a separate source (not the README rendered directly) stored as a TypeScript constant or dedicated content file. The existing `EnhancedMarkdown` component already handles GFM, blockquote alerts, mermaid, and KaTeX but does NOT include code syntax highlighting via shiki -- code blocks render with basic inline styling only. For help content, the current basic code styling is sufficient; shiki integration is optional and adds bundle complexity.

**Primary recommendation:** Use existing Dialog + ScrollArea + react-markdown stack. Store help content as structured data (sections array), not as a single markdown string, to enable sidebar TOC with smooth scrolling to section anchors.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- README structure: Friendly/casual tone, detailed per-feature usage walkthroughs, real screenshots, sections: Overview, Installation, Usage (detailed per feature), Tech Stack, Configuration, Themes & Customization, Contributing, License
- Help modal: Large centered modal (~70% width, ~80% height), left sidebar with TOC, fully theme-aware
- Help icon: Top-right header area (rightmost position), question mark circle icon (?), tooltip "Help & Docs", subtle glow on hover
- Content: Separate help content source (not README), images as thumbnails with lightbox expand, external links in new tab, internal anchors scroll within modal

### Claude's Discretion
- Component choice for modal (existing Dialog vs custom overlay)
- Code block rendering approach (Shiki vs simple styled blocks)
- Link behavior details for edge cases

### Deferred Ideas (OUT OF SCOPE)
None
</user_constraints>

## Standard Stack

### Core (Already Installed)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| react-markdown | ^10.1.0 | Render markdown content in help modal | Already used across 8+ files in codebase |
| remark-gfm | ^4.0.1 | GFM tables, strikethrough, task lists | Already paired with react-markdown throughout |
| @radix-ui/react-dialog | ^1.1.15 | Dialog primitive for help modal | Powers existing shadcn Dialog component |
| @radix-ui/react-scroll-area | ^1.2.10 | Custom scrollbar for modal content | Powers existing shadcn ScrollArea component |
| lucide-react | ^0.575.0 | CircleHelp icon for help button | Already used for all app icons |
| shiki | ^4.0.2 | Syntax highlighting (if used) | Already installed, used elsewhere |

### Supporting (Already Installed)
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| rehype-raw | ^7.0.0 | Allow raw HTML in markdown | If help content uses HTML embeds |
| rehype-sanitize | ^6.0.0 | Sanitize HTML output | Pair with rehype-raw for safety |

### No New Dependencies Needed
The entire phase can be built with existing packages. Do NOT install `@tailwindcss/typography` -- the project uses custom prose-style Tailwind classes directly (see Architecture Patterns).

## Architecture Patterns

### Recommended File Structure
```
src/
├── components/
│   ├── layout/
│   │   ├── app-shell.tsx          # ADD: HelpButton import + placement
│   │   └── help-modal.tsx         # NEW: Help modal with TOC sidebar
│   └── markdown/
│       └── enhanced-markdown.tsx  # EXISTING: Reuse for help content rendering
├── content/
│   └── help-sections.ts          # NEW: Structured help content data
└── public/
    └── screenshots/              # NEW: Real app screenshots for README + help
        ├── dashboard.png
        ├── trending.png
        ├── collections.png
        └── ...
```

### Pattern 1: Structured Help Content (Not One Big Markdown String)
**What:** Store help content as an array of sections with id, title, and markdown body. This enables the sidebar TOC to link to sections by id, and content to be scrolled to via `scrollIntoView`.
**When to use:** Always -- this is the locked approach for TOC navigation.
**Example:**
```typescript
// src/content/help-sections.ts
export interface HelpSection {
  id: string;
  title: string;
  content: string; // markdown string for this section
}

export const HELP_SECTIONS: HelpSection[] = [
  {
    id: "overview",
    title: "Overview",
    content: `RepoVault is your personal GitHub repository manager...`,
  },
  {
    id: "dashboard",
    title: "Dashboard",
    content: `The dashboard shows your starred repositories at a glance...`,
  },
  // ... one section per feature
];
```

### Pattern 2: Help Modal with Sidebar TOC using Dialog + ScrollArea
**What:** Override Dialog sizing to ~70%/~80%, split into left sidebar (TOC) and right content area, use ref-based scrolling.
**When to use:** For the help modal implementation.
**Example:**
```typescript
// Key pattern: Custom-sized Dialog with split layout
<DialogContent className="max-w-[70vw] h-[80vh] p-0 flex overflow-hidden">
  {/* Left sidebar TOC */}
  <nav className="w-56 shrink-0 border-r border-border p-4 overflow-y-auto">
    {sections.map((s) => (
      <button
        key={s.id}
        onClick={() => scrollToSection(s.id)}
        className={cn(
          "block w-full text-left text-sm px-3 py-1.5 rounded transition-colors",
          activeSection === s.id
            ? "bg-primary/10 text-primary"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        {s.title}
      </button>
    ))}
  </nav>
  {/* Right content area */}
  <ScrollArea className="flex-1">
    <div className="p-8">
      {sections.map((s) => (
        <section key={s.id} id={`help-${s.id}`} ref={/* register ref */}>
          <h2>{s.title}</h2>
          <EnhancedMarkdown content={s.content} className="..." />
        </section>
      ))}
    </div>
  </ScrollArea>
</DialogContent>
```

### Pattern 3: Help Button in App Shell Header
**What:** Add a CircleHelp icon button to the top-right header area, rightmost position, with tooltip and glow hover.
**When to use:** Single placement in app-shell.tsx.
**Example:**
```typescript
// In app-shell.tsx header, rightmost position
import { CircleHelp } from "lucide-react";

<div className="flex items-center gap-3">
  <NotificationBell />
  <AIStatusIndicator />
  <Tooltip>
    <TooltipTrigger asChild>
      <button
        onClick={() => setHelpOpen(true)}
        className="p-1.5 rounded-md text-muted-foreground hover:text-foreground transition-all duration-300 hover:shadow-[var(--glow-muted)]"
      >
        <CircleHelp className="size-5" />
      </button>
    </TooltipTrigger>
    <TooltipContent>Help & Docs</TooltipContent>
  </Tooltip>
</div>
```

### Pattern 4: Active Section Tracking via IntersectionObserver
**What:** Use IntersectionObserver to highlight the currently visible section in the TOC sidebar as the user scrolls.
**When to use:** For the help modal TOC active state.
**Example:**
```typescript
useEffect(() => {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          setActiveSection(entry.target.id.replace("help-", ""));
        }
      }
    },
    { rootMargin: "-20% 0px -70% 0px" }
  );
  // Observe all section elements
  sectionRefs.current.forEach((ref) => ref && observer.observe(ref));
  return () => observer.disconnect();
}, []);
```

### Pattern 5: Image Lightbox for Help Screenshots
**What:** Render images as thumbnails that expand on click using a simple overlay.
**When to use:** For screenshot images in help content.
**Example:**
```typescript
// Custom img component for react-markdown
const components = {
  img: ({ src, alt }) => (
    <button onClick={() => setLightboxSrc(src)}>
      <img
        src={src}
        alt={alt}
        className="max-w-sm rounded-lg border border-border cursor-pointer hover:border-primary/50 transition-colors"
      />
    </button>
  ),
};

// Lightbox overlay (when lightboxSrc is set)
{lightboxSrc && (
  <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center"
       onClick={() => setLightboxSrc(null)}>
    <img src={lightboxSrc} className="max-w-[90vw] max-h-[90vh] rounded-lg" />
  </div>
)}
```

### Anti-Patterns to Avoid
- **Rendering README.md directly in the modal:** User explicitly decided on separate content sources. Help content should diverge (skip installation, etc.).
- **Using `@tailwindcss/typography` prose plugin:** Not installed, not needed. Use custom Tailwind classes matching the existing viewer page patterns.
- **Single monolithic markdown string:** Breaks TOC section linking. Use structured sections array.
- **Dynamic import of help content:** The content is static text, not worth code-splitting. Import directly.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Modal overlay | Custom portal/overlay | shadcn Dialog (Radix) | Focus trap, ESC close, animation, a11y all handled |
| Custom scrollbar | Manual scroll styling | shadcn ScrollArea (Radix) | Cross-browser, theme-aware already |
| Markdown rendering | Custom parser | react-markdown + remark-gfm | Already used in 8+ places, handles GFM tables |
| Tooltip | Custom hover logic | shadcn Tooltip (base-ui) | Positioning, delay, animation handled |
| Section scroll tracking | Manual scroll event math | IntersectionObserver API | Native browser API, more reliable than scroll math |

**Key insight:** Every UI primitive needed (Dialog, ScrollArea, Tooltip) already exists as a shadcn component in the project. The markdown renderer is also already in place. This phase is primarily a content-authoring and composition exercise, not a library integration exercise.

## Common Pitfalls

### Pitfall 1: ScrollArea + IntersectionObserver Incompatibility
**What goes wrong:** IntersectionObserver needs a `root` option pointing to the scrollable container. Radix ScrollArea's actual scrollable element is a nested viewport div, not the ScrollArea root.
**Why it happens:** The Radix ScrollArea component wraps content in a `ScrollAreaViewport` element. If you observe intersections against the document root, they won't fire correctly because the scroll happens inside the viewport.
**How to avoid:** Get a ref to the ScrollArea viewport element (the `[data-slot="scroll-area-viewport"]` div) and pass it as the `root` option to IntersectionObserver. Alternatively, use `useRef` on a plain `div` with `overflow-y-auto` instead of ScrollArea for the content pane.
**Warning signs:** TOC active state never changes, or all sections appear active simultaneously.

### Pitfall 2: Dialog Content Sizing on Small Screens
**What goes wrong:** 70vw/80vh modal is too large on mobile, or content overflows on narrow screens.
**Why it happens:** Fixed viewport-relative sizing doesn't account for small screens.
**How to avoid:** Use responsive classes: `max-w-[70vw] md:max-w-[70vw] max-w-[95vw]` (mobile-first). Consider hiding the TOC sidebar on mobile or making it collapsible.
**Warning signs:** Modal extends beyond viewport on mobile, horizontal scrollbar appears.

### Pitfall 3: Screenshot File Size Bloating the Repo
**What goes wrong:** Raw PNG screenshots at full resolution can be 1-5MB each, with 9+ feature areas that's 10-45MB added to the repo.
**Why it happens:** Screenshots taken at high DPI without optimization.
**How to avoid:** Compress screenshots with a tool before committing. Target max 200KB per image. Use JPEG for photos/screenshots (smaller than PNG). Consider WebP format. Store in `public/screenshots/` for Next.js static serving.
**Warning signs:** Git push takes unusually long, repo clone size balloons.

### Pitfall 4: Prose Styling Without Typography Plugin
**What goes wrong:** Using `prose prose-invert` classes without `@tailwindcss/typography` installed means those classes do nothing.
**Why it happens:** The project uses `prose` classes in viewer pages but the typography plugin is NOT installed. These classes are likely non-functional.
**How to avoid:** For help content, use explicit Tailwind classes on markdown elements via react-markdown's `components` prop. The existing `EnhancedMarkdown` component already does custom inline styling for code blocks. Extend this pattern for headings, paragraphs, lists, etc.
**Warning signs:** Markdown renders as unstyled text despite `prose` classes.

### Pitfall 5: Help Modal Z-Index vs Other Modals
**What goes wrong:** Help modal appears behind command palette or other overlays.
**Why it happens:** Dialog already uses z-50, but if the lightbox needs a higher z-index, it must go above the dialog overlay.
**How to avoid:** Lightbox overlay should use z-[60] or higher to layer above the Dialog's z-50. Command palette conflicts are unlikely since both are Radix dialogs (only one should be open at a time).
**Warning signs:** Clicking a screenshot thumbnail shows nothing (lightbox is behind modal overlay).

## Code Examples

### Existing Dialog Pattern (from keyboard-shortcuts-modal.tsx)
```typescript
// Source: src/components/layout/keyboard-shortcuts-modal.tsx
// The project uses custom events to toggle modals
useEffect(() => {
  function handler() { setOpen((prev) => !prev); }
  document.addEventListener("toggle-shortcuts-modal", handler);
  return () => document.removeEventListener("toggle-shortcuts-modal", handler);
}, []);

return (
  <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent showCloseButton>
      <DialogHeader>
        <DialogTitle>Keyboard Shortcuts</DialogTitle>
      </DialogHeader>
      {/* content */}
    </DialogContent>
  </Dialog>
);
```

### Existing App Shell Header Layout (from app-shell.tsx)
```typescript
// Source: src/components/layout/app-shell.tsx
// Header right side -- help icon goes AFTER AIStatusIndicator (rightmost)
<div className="flex items-center gap-3">
  <NotificationBell />
  <AIStatusIndicator />
  {/* HelpButton goes here -- rightmost position */}
</div>
```

### Existing Glow Hover Pattern
```typescript
// Source: Multiple components (repo-card, filter-chips, etc.)
// Standard glow-on-hover using CSS variable
className="hover:shadow-[var(--glow-muted)] transition-all duration-300"
// For stronger glow:
className="hover:shadow-[var(--glow)] transition-all duration-300"
```

### Existing Theme-Aware Styling
```typescript
// Source: src/app/globals.css, src/components/providers/theme-provider.tsx
// 6 themes: tron, ares, clu, athena, aphrodite, poseidon
// All CSS variables auto-switch: --primary, --background, --card, --border, etc.
// Any component using these variables is automatically theme-aware.
// The Dialog component already uses bg-background, border, etc. -- fully theme-aware.
```

### Markdown Styling Pattern (Without Typography Plugin)
```typescript
// Source: Derived from src/app/(viewer)/[owner]/[repo]/page.tsx patterns
// Since @tailwindcss/typography is NOT installed, style markdown via components prop:
const markdownComponents = {
  h1: ({ children }) => <h1 className="text-2xl font-bold text-foreground border-b border-border pb-2 mb-4">{children}</h1>,
  h2: ({ children }) => <h2 className="text-xl font-semibold text-foreground border-b border-border pb-2 mb-3 mt-8">{children}</h2>,
  p: ({ children }) => <p className="text-muted-foreground mb-4 leading-relaxed">{children}</p>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener" className="text-primary hover:text-primary/80">{children}</a>,
  ul: ({ children }) => <ul className="list-disc pl-6 mb-4 text-muted-foreground space-y-1">{children}</ul>,
  // ... etc
};
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| MDX files for docs | react-markdown with component overrides | Standard since react-markdown v9+ | No build-time compilation needed |
| prose plugin for styling | Custom component overrides in react-markdown | N/A (project-specific) | No extra dependency needed |
| Separate docs site | In-app help modal | N/A (user decision) | Better UX, single deployment |

**Important note:** The project uses Tailwind v4 (^4.2.1). Tailwind v4 changed how plugins work -- they use `@plugin` directive instead of `plugins: []` in config. If the typography plugin were needed, it would be `@plugin "@tailwindcss/typography"` in CSS, not a config file entry. But it is NOT needed for this phase.

## Open Questions

1. **Screenshot capture method**
   - What we know: Real screenshots are required (not placeholders). The app has 6 themes.
   - What's unclear: Which theme should screenshots use? Should we show multiple themes?
   - Recommendation: Use the default theme (tron/cyan) for all README screenshots. Mention theme options in text. The help modal could show 1-2 theme comparison images in the Themes section.

2. **Help content scope for MVP**
   - What we know: Each feature area needs a section. There are 9+ feature areas (Dashboard, Trending, Collections, Projects, Tags, AI Scout, All Repos, Compare, Settings).
   - What's unclear: How detailed should each section be? Full paragraph descriptions or brief bullets?
   - Recommendation: Match the README's detailed walkthrough approach -- each section gets 2-4 sentences describing the feature plus bullet points for key interactions. This keeps help content useful without being overwhelming.

3. **Keyboard shortcut for help modal**
   - What we know: The keyboard-shortcuts-modal uses "?" key. The help modal needs a trigger.
   - What's unclear: Should the help modal also have a keyboard shortcut? If so, which key?
   - Recommendation: Add "h" as a keyboard shortcut for help (when no input focused), or use F1 which is the universal help key. But this is optional -- the icon button is the primary trigger.

## Sources

### Primary (HIGH confidence)
- Codebase inspection: `src/components/ui/dialog.tsx` -- shadcn Dialog with Radix, supports custom className overrides
- Codebase inspection: `src/components/ui/scroll-area.tsx` -- shadcn ScrollArea with Radix
- Codebase inspection: `src/components/markdown/enhanced-markdown.tsx` -- existing markdown renderer
- Codebase inspection: `src/components/layout/app-shell.tsx` -- header layout for icon placement
- Codebase inspection: `src/components/layout/keyboard-shortcuts-modal.tsx` -- existing modal pattern
- Codebase inspection: `src/components/providers/theme-provider.tsx` -- 6 themes (tron, ares, clu, athena, aphrodite, poseidon)
- Codebase inspection: `package.json` -- all dependencies verified installed

### Secondary (MEDIUM confidence)
- Tailwind v4 plugin system: `@plugin` directive replaces config-based plugins
- IntersectionObserver + Radix ScrollArea: root option needed for nested scrollable container

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all libraries already installed and used in codebase
- Architecture: HIGH -- patterns derived from existing codebase components
- Pitfalls: HIGH -- identified from direct codebase inspection (e.g., missing typography plugin)
- Content structure: MEDIUM -- help content scope/depth is a judgment call

**Research date:** 2026-03-24
**Valid until:** 2026-04-24 (stable -- no fast-moving dependencies)
