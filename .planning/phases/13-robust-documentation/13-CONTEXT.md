# Phase 13: Robust Documentation - Context

**Gathered:** 2026-03-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Two deliverables: (1) a comprehensive README.md covering application overview, installation, usage, tech stack, configuration, themes, and contributing/license; (2) an in-app help modal triggered by a help icon that displays dedicated help content with sidebar TOC navigation. The README and in-app help are separate content sources — they share the same information but the in-app content can diverge (e.g., skip installation instructions).

</domain>

<decisions>
## Implementation Decisions

### README structure & depth
- Friendly/casual tone — approachable, conversational, like a dev blog walkthrough
- Detailed walkthrough for Usage section — each feature gets a subsection with description and key interactions
- Real screenshots embedded in the README (not placeholders)
- Sections: Overview, Installation, Usage (detailed per feature), Tech Stack, Configuration, Themes & Customization, Contributing, License

### Help modal design
- Large centered modal (~70% width, ~80% height) with generous reading space
- Left sidebar with table of contents — section links that scroll to relevant headings
- Fully theme-aware — modal background, text, code blocks all follow current theme (ares, tron, etc.)

### Help icon placement
- Top-right header area, rightmost position
- Question mark circle icon (?) — universally recognized
- Tooltip on hover: "Help & Docs"
- Subtle glow on hover matching the app's glow system

### Content rendering
- Separate help content source (not rendering README.md directly) — can diverge from README for in-app relevance
- Images render as thumbnails that expand on click (lightbox pattern)
- External links open in new tab; internal anchors scroll within the modal

### Claude's Discretion
- Component choice for modal (existing Dialog vs custom overlay — whichever integrates cleanest)
- Code block rendering approach (Shiki vs simple styled blocks — whatever looks best with available infrastructure)
- Link behavior details for edge cases

</decisions>

<specifics>
## Specific Ideas

- README should cover all major feature areas: Dashboard, Trending, Collections, Projects, Tags, AI Scout, All Repos, Compare, Settings
- Each feature walkthrough should describe what it does and key interactions
- Tech stack section lists key technologies (Next.js, Prisma, shadcn/ui, TheGridCN, etc.)
- Configuration section covers environment variables, GitHub token setup, sync settings
- Themes & customization section documents available themes and glow intensity options

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 13-robust-documentation*
*Context gathered: 2026-03-24*
