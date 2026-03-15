# Codebase Structure

**Analysis Date:** 2026-03-15

## Directory Layout

```
tp1/
├── src/
│   ├── app/                              # Next.js App Router pages and API routes
│   │   ├── (dashboard)/                  # Protected route group
│   │   │   ├── collections/              # Collections management pages
│   │   │   ├── compare/                  # Repo comparison tool
│   │   │   ├── repos/                    # Repository browser pages
│   │   │   ├── scout/                    # AI recommendation chat interface
│   │   │   ├── settings/                 # User settings
│   │   │   ├── tags/                     # Tags management
│   │   │   ├── terminal/                 # Terminal/command interface
│   │   │   ├── trending/                 # Trending repositories view
│   │   │   ├── layout.tsx                # Dashboard layout wrapper
│   │   │   └── page.tsx                  # Dashboard home/index
│   │   ├── api/                          # REST API endpoints
│   │   │   ├── auth/                     # NextAuth handlers
│   │   │   ├── chat/                     # Chat session endpoints
│   │   │   ├── collections/              # Collection CRUD endpoints
│   │   │   ├── compare/                  # Comparison endpoints
│   │   │   ├── import/                   # GitHub import endpoints
│   │   │   ├── repos/                    # Repository endpoints
│   │   │   ├── settings/                 # Settings endpoints
│   │   │   ├── tags/                     # Tags endpoints
│   │   │   └── trending/                 # Trending repos endpoint
│   │   ├── login/                        # Public login page
│   │   ├── globals.css                   # Global Tailwind styles
│   │   └── layout.tsx                    # Root layout, wraps all pages
│   ├── components/                       # React components organized by feature
│   │   ├── auth/                         # Authentication components
│   │   ├── collections/                  # Collection management components
│   │   ├── compare/                      # Comparison view components
│   │   ├── dashboard/                    # Dashboard-specific components
│   │   ├── github-viewer/                # GitHub README/file viewer
│   │   ├── layout/                       # App shell and navigation
│   │   ├── providers/                    # Context providers (SessionProvider)
│   │   ├── repos/                        # Repository list/detail components
│   │   ├── scout/                        # AI Scout chat components
│   │   └── tags/                         # Tag management components
│   ├── lib/                              # Service layer and utilities
│   │   ├── auth.ts                       # NextAuth config, session extension
│   │   ├── github.ts                     # GitHub API wrapper
│   │   ├── scout-ai.ts                   # AI recommendation engine
│   │   └── prisma.ts                     # Prisma client singleton
│   ├── generated/                        # Generated code (Prisma types)
│   │   └── prisma/                       # Prisma client output
│   └── middleware.ts                     # Route protection middleware
├── prisma/
│   └── schema.prisma                     # Database schema
├── public/                               # Static assets
├── .planning/
│   └── codebase/                         # Architecture documentation
├── package.json                          # Dependencies
├── next.config.ts                        # Next.js config
├── tsconfig.json                         # TypeScript config
├── tailwind.config.ts                    # Tailwind CSS config
└── .env                                  # Environment variables (local)
```

## Directory Purposes

**src/app/**
- Purpose: Next.js App Router implementation; pages, layouts, and API routes
- Contains: Route handlers, page components, API endpoints
- Key files: `layout.tsx` (root), `(dashboard)/layout.tsx` (protected), `login/page.tsx` (public), `api/**/route.ts` (endpoints)

**src/app/(dashboard)/**
- Purpose: Protected dashboard routes, wrapped by auth middleware
- Contains: Page components for repos, collections, tags, scout, compare, trending, terminal, settings
- Pattern: One subdirectory per major feature, `page.tsx` for the route, `[id]/page.tsx` for detail view

**src/app/api/**
- Purpose: REST API endpoints for frontend and external consumers
- Contains: Route handlers using Next.js `route.ts` pattern (GET, POST, PATCH, DELETE)
- Organized by resource: `repos/`, `collections/`, `chat/`, `tags/`, `compare/`, `trending/`, `settings/`, `import/`

**src/components/**
- Purpose: Reusable React components, organized by domain
- Contains: Functional components with hooks, client-side interactivity
- Naming: `ComponentName.tsx` for single-component files, subdirectory for component groups

**src/lib/**
- Purpose: Business logic, external integrations, and shared utilities
- Contains: GitHub API wrapper (`github.ts`), AI recommendation engine (`scout-ai.ts`), auth config (`auth.ts`), Prisma client (`prisma.ts`)
- No utility functions file; logic is tightly scoped to domain concerns

**src/generated/**
- Purpose: Auto-generated code from Prisma
- Contains: Prisma client types and runtime
- Committed: Yes (to ensure reproducible types across CI/CD)
- Generated: By `prisma generate` command

**prisma/**
- Purpose: Database schema and migrations
- Contains: `schema.prisma` with models for User, Repo, Collection, Tag, ChatSession, etc.
- Pattern: Single schema file; uses Prisma's built-in SQLite provider + LibSQL adapter

## Key File Locations

**Entry Points:**
- `src/app/layout.tsx`: Root HTML structure, fonts, CSS, AuthSessionProvider
- `src/app/(dashboard)/layout.tsx`: Dashboard layout with AppShell
- `src/app/login/page.tsx`: Public login page
- `src/app/(dashboard)/page.tsx`: Dashboard home/index
- `src/middleware.ts`: Route protection (enforces `/dashboard` auth requirement)

**Configuration:**
- `package.json`: Dependencies and build scripts
- `tsconfig.json`: TypeScript compiler config
- `next.config.ts`: Next.js build config
- `tailwind.config.ts`: Tailwind CSS theme and plugins
- `prisma/schema.prisma`: Database schema
- `prisma.config.ts`, `prisma.config.runtime.ts`: Prisma adapter config

**Core Logic:**
- `src/lib/auth.ts`: NextAuth config, session extension, requireAuth() helper
- `src/lib/github.ts`: GitHub API wrapper (fetch repos, search, releases, readme)
- `src/lib/scout-ai.ts`: AI recommendation engine (query builder, Python agent call, fallback scoring)
- `src/lib/prisma.ts`: Prisma client singleton with LibSQL adapter

**Authentication & Auth:**
- `src/components/auth/login-button.tsx`: GitHub OAuth trigger
- `src/components/auth/user-menu.tsx`: User profile menu
- `src/app/api/auth/[...nextauth]/route.ts`: NextAuth route handler
- `src/components/providers/session-provider.tsx`: Session context provider (wraps app)

**API Routes:**
- `src/app/api/repos/route.ts`: GET list with filters, search
- `src/app/api/repos/[id]/route.ts`: GET details, PATCH notes
- `src/app/api/repos/import/route.ts`: POST import from GitHub
- `src/app/api/collections/route.ts`: CRUD collections
- `src/app/api/tags/route.ts`: CRUD tags
- `src/app/api/chat/route.ts`: POST create session, GET list
- `src/app/api/chat/[sessionId]/messages/route.ts`: POST save message with AI response
- `src/app/api/trending/route.ts`: GET trending repos

**UI Components (Organized by Domain):**
- **Auth:** `src/components/auth/login-button.tsx`, `user-menu.tsx`
- **Dashboard:** `src/components/dashboard/repo-card.tsx`, `repo-grid.tsx`, `search-bar.tsx`, `filter-chips.tsx`, `import-button.tsx`, `stats-bar.tsx`
- **Repos:** `src/components/repos/file-tree.tsx`, `readme-viewer.tsx`, `clone-dropdown.tsx`
- **Collections:** `src/components/collections/collection-card.tsx`, `collection-badge.tsx`, `create-collection-modal.tsx`, `collection-manager.tsx`
- **Compare:** `src/components/compare/comparison-table.tsx`, `comparison-charts.tsx`, `activity-timeline.tsx`, `repo-selector.tsx`
- **Scout:** Chat interface components in `src/components/scout/`
- **Layout:** `src/components/layout/app-shell.tsx`, `sidebar.tsx`
- **GitHub Viewer:** `src/components/github-viewer/GitHubViewerPane.tsx`, `FileTreeBrowser.tsx`, `ReadmeViewer.tsx`

## Naming Conventions

**Files:**
- Pages: `page.tsx` (required by Next.js)
- Layouts: `layout.tsx` (required by Next.js)
- API routes: `route.ts` (required by Next.js)
- Middleware: `middleware.ts` (required by Next.js)
- Components: PascalCase `ComponentName.tsx` (e.g., `RepoCard.tsx`, `SearchBar.tsx`)
- Utils/services: camelCase `serviceName.ts` (e.g., `github.ts`, `scout-ai.ts`, `auth.ts`)
- Styles: `globals.css` for global, component-scoped via Tailwind @apply or className
- Types: Defined inline in files or as exported interfaces (e.g., `NormalizedRepo`, `ScoutResponse`)

**Directories:**
- Features: lowercase plural (e.g., `components/`, `repos/`, `collections/`)
- Organizing principle: co-locate by feature domain (all repo-related components in `components/repos/`)
- Grouped routes: parentheses for grouping without URL impact (e.g., `(dashboard)/`)

**Functions:**
- camelCase: `fetchStarredRepos()`, `buildSearchQueries()`, `requireAuth()`
- Naming convention: verb + noun pattern indicating action (fetch, build, validate, create)

**Variables:**
- camelCase for all: `sessionToken`, `repoData`, `isAuthenticated`
- Boolean prefix: `is`, `has`, `should` (e.g., `isArchived`, `hasError`)

**Types/Interfaces:**
- PascalCase: `NormalizedRepo`, `ScoutResponse`, `SessionWithToken`, `GitHubApiError`
- Suffix convention: `...Response`, `...Request`, `...Error` for specific patterns

## Where to Add New Code

**New Feature (e.g., New Dashboard Section):**
- Create page component: `src/app/(dashboard)/[feature]/page.tsx`
- Create API routes: `src/app/api/[feature]/route.ts` (and `[id]/route.ts` if needed)
- Create components: `src/components/[feature]/` subdirectory with feature-specific components
- Add to sidebar navigation in `src/components/layout/sidebar.tsx`
- Add database models if needed: `prisma/schema.prisma`, then `prisma migrate dev`

**New API Endpoint:**
- Create directory structure: `src/app/api/[resource]/`
- Create `route.ts` file with handler functions (GET, POST, PATCH, DELETE)
- Start with auth check: `const session = await auth()` or `requireAuth()`
- Use Prisma for database access: `import { prisma } from "@/lib/prisma"`
- Return NextResponse.json() with consistent error structure: `{ error: "...", status: ... }`

**New Component:**
- Place in appropriate feature directory: `src/components/[feature]/ComponentName.tsx`
- Use "use client" directive if needs interactivity (useState, useEffect, event handlers)
- Import styles via Tailwind className prop
- Export as default or named export
- Keep component focused; extract into multiple files if >150 lines

**New Business Logic/Service:**
- Create file in `src/lib/`: e.g., `src/lib/stripe.ts`, `src/lib/search.ts`
- Export functions and types/interfaces
- Encapsulate external API calls and data transformations
- Use custom error classes for domain-specific errors (see `GitHubApiError` pattern)

**New Database Model:**
- Add model to `prisma/schema.prisma`
- Run `npx prisma migrate dev --name add_[model_name]` to create migration
- Prisma client automatically regenerated to `src/generated/prisma/`
- Access model in API routes via `prisma.[modelName].findMany()` etc.

**New Utility/Helper:**
- If domain-specific: add to existing `src/lib/` file (e.g., new GitHub API function → `github.ts`)
- If cross-cutting: create new file (e.g., `src/lib/validation.ts` for form validation helpers)
- Export as named function with JSDoc comments
- Write inline types; no separate types file needed for <100 LOC helpers

## Special Directories

**src/generated/**
- Purpose: Auto-generated Prisma client and types
- Generated: By `npx prisma generate` (run automatically during migrations)
- Committed: Yes, to ensure consistent types across environments
- Modification: Never manually edit; regenerate by running Prisma commands

**public/**
- Purpose: Static assets served at root (images, icons, fonts)
- Generated: No (manually added files)
- Committed: Yes
- Access: Via `/filename` in src code (e.g., `<Image src="/logo.png" />`)

**.next/**
- Purpose: Build output and cache
- Generated: Yes (by `next build` command)
- Committed: No (in .gitignore)
- Modification: Never manually; clean with `rm -rf .next` if needed

**.planning/codebase/**
- Purpose: Architecture and codebase documentation
- Generated: No (manually written by agents)
- Committed: Yes (version-controlled docs)
- Contents: ARCHITECTURE.md, STRUCTURE.md, CONVENTIONS.md, TESTING.md, STACK.md, INTEGRATIONS.md, CONCERNS.md

**prisma/**
- Purpose: Database schema and Prisma configuration
- Contents: `schema.prisma` (single source of truth), migrations (created by Prisma)
- Committed: Yes (both schema and migrations)
- Migrations: Located in `prisma/migrations/` (auto-created by `prisma migrate dev`)

---

*Structure analysis: 2026-03-15*
