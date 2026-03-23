# Phase 8: In-Pane File Viewer - Context

**Gathered:** 2026-03-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Clicking a file in the code browser displays syntax-highlighted content inside the pane instead of opening GitHub in a new tab. Covers file content display, breadcrumb navigation, binary/image handling, and large file truncation. Does not include editing, diffing, or search-within-file capabilities.

</domain>

<decisions>
## Implementation Decisions

### File content layout
- Subtle gutter line numbers (dimmed/muted) in a narrow left column with a separator
- Filename header bar above the code area showing: filename, language badge, file size
- Code area fills remaining vertical space below the header
- Horizontal scroll for long lines (no word wrap) — preserves code formatting
- Copy-to-clipboard button in the filename header bar — copies entire file content

### Navigation & breadcrumbs
- Clickable breadcrumb segments: each path part (e.g. `src / components / ui / button.tsx`) is independently clickable
- Clicking a breadcrumb segment navigates back to that directory with the folder expanded in the tree
- GitHub icon/link always visible in the filename header bar — opens the file on GitHub
- Brief fade transition when switching between files — subtle visual indicator of content change

### Binary & image handling
- Image files render centered on the dark cyberpunk background with dimensions displayed below
- SVG files render as images (not as code)
- Non-image binary files show a type icon placeholder, filename, size, and "View on GitHub" link
- Binary message: "Binary file — cannot be displayed as text."

### Truncation & large files
- 2000-line limit with inline banner at the cutoff point: "Showing 2,000 of X lines" with "View full file on GitHub" link
- Skeleton line placeholders as loading state while fetching file content
- Inline error message with "View on GitHub" fallback link on API failure
- Cache fetched file content in memory per session — re-clicking the same file is instant

### Claude's Discretion
- Which image formats get inline preview (browser-native set)
- Exact skeleton animation design
- Error message wording and styling
- Cache eviction strategy (if needed)
- Fade transition timing and easing

</decisions>

<specifics>
## Specific Ideas

- Line numbers styled like VS Code's subtle gutter: dimmed, narrow, with a thin separator line
- Image preview centered like a lightbox on the dark background — not stretched to fill width
- Truncation banner appears inline after the last rendered line, not as a modal or toast
- File header bar pattern: `icon filename · Language · size [copy] [github]`

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 08-in-pane-file-viewer*
*Context gathered: 2026-03-22*
