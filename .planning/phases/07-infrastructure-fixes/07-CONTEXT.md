# Phase 7 Context: Infrastructure Fixes

## Synthwave-84 Theme Customization

**Decision:** Configure Shiki with synthwave-84 theme for code blocks only. The surrounding app chrome (cards, sidebar, backgrounds) stays as-is in this phase. TheGridcn (Tron-style shadcn addon) integration is deferred to a future phase.

**Specifics:**
- Shiki uses synthwave-84 theme with cyberpunk background color replacement
- Ensure the configured colors don't conflict with a future theGridcn adoption (deep navy/purple backgrounds, cyan/neon accents, glowing borders)
- No app-wide reskinning in this phase

**Deferred idea:** TheGridcn (thegridcn.com) integration as a new phase — full Tron-style reskin of sidebar, cards, and app chrome. Multiple themes available. User wants all elements: glowing card borders, dark card backgrounds, cyan accents, uppercase header typography. Add as a future phase when ready.

## Default Branch Fallback Behavior

**Decision:** Show an inline warning banner + fall back to `main`.

**Specifics:**
- When the GitHub API doesn't return a default branch, render an inline warning banner at the top of the file tree panel (not a full empty-state)
- The banner surfaces the specific reason: rate limit, network error, repo not found, etc.
- Below the banner, render the file tree using `main` as the fallback branch
- User can still navigate manually if the fallback is wrong
- No retry button — the banner is informational only
- Log the error for debugging

## Build Error Resolution Boundary

**Decision:** Fix all type errors found by `tsc --noEmit`, not just the two named ones.

**Specifics:**
- The two known errors (StatsBarProps mismatch, prisma/adapter-libsql) are the minimum
- If additional type errors surface during the build, fix them all in this phase
- Goal is zero type errors from `tsc --noEmit`
- Boundary: fix errors, not warnings. Don't refactor working code for style
