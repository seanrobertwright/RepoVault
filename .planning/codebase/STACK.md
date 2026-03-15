# Technology Stack

**Analysis Date:** 2026-03-15

## Languages

**Primary:**
- TypeScript 5.x - Full codebase including React components, Next.js API routes, and server utilities
- JavaScript (ESM) - Build configuration files (`eslint.config.mjs`, `postcss.config.mjs`)

**Secondary:**
- Python - AI agent service for repository analysis and recommendations (`python-agent/` directory)
- SQL (via Prisma) - Database queries for SQLite

## Runtime

**Environment:**
- Node.js 20.x (inferred from TypeScript config and Next.js 16.x requirements)
- Python 3.x - For the Python AI agent service

**Package Manager:**
- npm - Primary package manager
- Lockfile: `package-lock.json` (present)

## Frameworks

**Core:**
- Next.js 16.1.6 - Full-stack React framework with API routes, server components
- React 19.2.3 - UI library
- React DOM 19.2.3 - React rendering

**Data & ORM:**
- Prisma 7.4.1 - Database ORM and migrations
- @prisma/client 7.4.1 - Prisma client generated code

**Authentication:**
- NextAuth 5.0.0-beta.30 - OAuth authentication with GitHub provider
- @auth/prisma-adapter 2.11.1 - Prisma adapter for NextAuth session storage

**Styling & UI:**
- Tailwind CSS 4.2.1 - Utility-first CSS framework
- @tailwindcss/postcss 4.2.1 - PostCSS plugin for Tailwind
- Lucide React 0.575.0 - Icon library

**Markdown & Content:**
- React Markdown 10.1.0 - Markdown rendering in React
- Remark GFM 4.0.1 - GitHub Flavored Markdown support
- Rehype Raw 7.0.0 - HTML passthrough in markdown
- Rehype Sanitize 6.0.0 - HTML sanitization

**Database Driver:**
- @libsql/client 0.17.0 - SQLite client for libSQL compatibility
- @prisma/adapter-libsql 7.4.1 - Prisma adapter for libSQL

## Key Dependencies

**Critical:**
- next-auth - Enables GitHub OAuth authentication flow
- prisma - Manages database schema, migrations, and type-safe queries
- @libsql/client - Provides SQLite database access with libSQL adapter

**Infrastructure:**
- lucide-react - Provides consistent icon set across UI
- react-markdown - Renders repository descriptions and documentation
- rehype-sanitize - Prevents XSS attacks in markdown content

## Configuration

**Environment:**
- Database connection via `DATABASE_URL` environment variable
- GitHub OAuth credentials via `GITHUB_ID` and `GITHUB_SECRET`
- NextAuth secret via `NEXTAUTH_SECRET`
- Trust host configuration via `AUTH_TRUST_HOST`

**Required env vars:**
- `DATABASE_URL` - SQLite file path or libSQL connection string
- `GITHUB_ID` - GitHub OAuth app ID
- `GITHUB_SECRET` - GitHub OAuth app secret
- `NEXTAUTH_SECRET` - Session encryption key
- `NEXTAUTH_URL` - Application URL for OAuth callback (defaults to `http://localhost:6809`)

**Build:**
- `tsconfig.json` - TypeScript configuration with path aliases (`@/*` → `./src/*`)
- `next.config.ts` - Next.js config with standalone output, image optimization for avatars.githubusercontent.com
- `eslint.config.mjs` - ESLint configuration using Next.js core web vitals and TypeScript rules
- `postcss.config.mjs` - PostCSS configuration for Tailwind CSS
- `prisma.config.ts` - Prisma configuration with database URL from environment

## Platform Requirements

**Development:**
- Node.js 20.x or compatible
- npm for package management
- Git for version control
- Docker & Docker Compose (optional, for containerized development)

**Production:**
- Node.js 20.x runtime
- SQLite database file or libSQL-compatible database
- Environment variables for secrets (GITHUB_ID, GITHUB_SECRET, NEXTAUTH_SECRET)
- Port 6809 exposed for web application
- GitHub OAuth app configured with callback URL pointing to `NEXTAUTH_URL`

## Build & Dev Commands

**From package.json:**
- `npm run dev` - Start development server on port 6809
- `npm run build` - Build Next.js application for production
- `npm start` - Start production server on port 6809
- `npm run lint` - Run ESLint

**Docker:**
- `Dockerfile.app` - Builds Next.js application container
- `Dockerfile.agent` - Builds Python AI agent container
- `docker-compose.yml` - Orchestrates both services with shared data volumes

---

*Stack analysis: 2026-03-15*
