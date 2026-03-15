# Coding Conventions

**Analysis Date:** 2026-03-15

## Naming Patterns

**Files:**
- React components: PascalCase, single file per component (e.g., `RepoCard.tsx`, `SearchBar.tsx`)
- Page components: lowercase with hyphens (e.g., `page.tsx`, `[id]`, `collections-client.tsx`)
- API routes: kebab-case with `route.ts` extension (e.g., `/api/collections/route.ts`, `/api/chat/[sessionId]/route.ts`)
- Utilities and helpers: camelCase (e.g., `prisma.ts`, `auth.ts`, `scout-ai.ts`, `github.ts`)

**Functions:**
- Component functions: PascalCase for exported components (e.g., `export function RepoCard`)
- Event handlers: camelCase prefix with `handle` (e.g., `handleClick`, `handleSelectRepo`, `handleClearAll`, `handleRemoveFilter`)
- Async functions: camelCase (e.g., `fetchSessions`, `createSession`, `buildSearchQueries`)
- Internal utility functions: camelCase (e.g., `formatCount`, `formatTimeAgo`, `parseNextPageUrl`, `githubFetch`)

**Variables:**
- State variables: camelCase (e.g., `selectedRepo`, `searchValue`, `isLoading`, `sidebarOpen`)
- Boolean flags: camelCase with `is` or `has` prefix (e.g., `isHovered`, `isVisible`, `hasPages`, `isArchived`)
- Constants: UPPER_SNAKE_CASE for truly immutable module-level constants (e.g., `REPO_COLORS`, `GITHUB_API_BASE`)
- React hooks state: follow useState pattern with paired variables (e.g., `const [search, setSearch] = useState("")`)

**Types:**
- Interfaces: PascalCase with `Props` or `Data` suffix for component props and data types (e.g., `RepoCardProps`, `RepoCardData`, `SearchBarProps`, `CollectionCardData`)
- Type aliases: PascalCase (e.g., `Tab`, `SessionWithToken`)
- Exported data interfaces: PascalCase without suffix (e.g., `NormalizedRepo`, `RepoSuggestion`, `GitHubInfo`)
- API-related: `Response`, `Request` suffixes (e.g., `ScoutResponse`)

## Code Style

**Formatting:**
- No Prettier config file in use; code follows Next.js default styling
- Spacing: 2-space indentation (standard Next.js)
- Line length: Variable, no hard limit enforced
- Quotes: Double quotes for strings and imports
- Semicolons: Always included

**Linting:**
- ESLint configured via `eslint.config.mjs` with Next.js presets
- Uses `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`
- Ignores: `.next/`, `out/`, `build/`, `next-env.d.ts`
- No custom ESLint rules beyond Next.js defaults

## Import Organization

**Order:**
1. External React/Next.js libraries (e.g., `import { useState } from "react"`)
2. Next.js framework imports (e.g., `import Link from "next/link"`)
3. External UI libraries (e.g., `import { Star, GitFork } from "lucide-react"`)
4. Relative imports from `@/lib` utilities (e.g., `import { prisma } from "@/lib/prisma"`)
5. Relative imports from `@/components` (e.g., `import { RepoCard } from "@/components/dashboard/repo-card"`)
6. Type imports separated (e.g., `import type { RepoCardData } from "@/components/dashboard/repo-card"`)

**Path Aliases:**
- `@/*` resolves to `./src/*` (configured in `tsconfig.json`)
- Used consistently throughout codebase for internal imports
- Example: `import { prisma } from "@/lib/prisma"` instead of relative paths

## Error Handling

**Patterns:**
- API routes: try-catch wrapping database and external calls, returning `NextResponse.json` with error objects
- Consistent error response format: `{ error: "Human-readable message" }` with appropriate HTTP status codes
- Error logging via `console.error()` with route identifier (e.g., `console.error("GET /api/collections error:", error)`)
- Client-side: error state variables (e.g., `error`, `setError`) with user-friendly messages
- Response status codes: 401 for unauthorized, 403 for forbidden, 400 for bad request, 404 for not found, 500 for internal errors
- Example from `src/app/api/collections/route.ts`: Check auth first, validate required fields, handle database errors with status codes

## Logging

**Framework:** `console.error()` and `console.log()` (native Node.js/browser)

**Patterns:**
- Error logging in API routes: `console.error("ROUTE_OPERATION error:", error)` with operation identifier
- Success messages: No production logging for successful operations
- Client-side: Errors logged for debugging (e.g., `console.error("Failed to fetch sessions:", err)`)
- No structured logging framework (Winston, Pino) in use

## Comments

**When to Comment:**
- Comments used for section headers in JSX (e.g., `{/* Page header border container */}`)
- Algorithm explanations for complex logic (e.g., `formatTimeAgo` function includes step-by-step date math)
- Inline clarifications for non-obvious database queries
- Minimal comments; code structure and naming should be self-documenting

**JSDoc/TSDoc:**
- Used for exported utility functions and interfaces
- Example from `src/lib/github.ts`:
  ```typescript
  /**
   * Parse the Link header from GitHub API responses to find the next page URL.
   */
  function parseNextPageUrl(linkHeader: string | null): string | null
  ```
- Interface documentation uncommon; props and return types are self-evident from names

## Function Design

**Size:**
- Small, focused functions preferred (most <50 lines)
- Larger components acceptable if they manage distinct UI sections
- Example: `RepoCard` is 209 lines; large due to extensive inline styling and conditional rendering

**Parameters:**
- Destructured object parameters for components (e.g., `{ value, onChange, placeholder }`)
- Single responsibility per parameter
- Typed parameters with interfaces for complex props
- Optional parameters marked with `?`

**Return Values:**
- Components return JSX.Element
- Async API functions return `NextResponse` or `Promise<Response>`
- Utility functions explicit about return types
- Null/undefined returns used for optional fields (e.g., `error: string | null`)

## Module Design

**Exports:**
- Server components exported as default (e.g., `export default async function DashboardPage()`)
- Client components exported as named exports (e.g., `export function DashboardClient()`)
- Types exported separately (e.g., `export interface RepoCardData`)
- Utilities exported as named exports

**Barrel Files:**
- Not used; components imported directly from their files
- Example: Import `RepoCard` from `src/components/dashboard/repo-card.tsx`, not from a barrel export

**Styling:**
- Tailwind CSS for component styling (inline classes)
- Inline style objects for dynamic values (e.g., `style={{ backgroundColor: langColor || "#8888aa" }}`)
- CSS custom properties used in theme colors (e.g., `text-[#e0e0ff]`, `bg-[#16162a]`)
- No separate CSS/SCSS files in use

---

*Convention analysis: 2026-03-15*
