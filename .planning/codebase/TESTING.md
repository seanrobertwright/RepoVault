# Testing Patterns

**Analysis Date:** 2026-03-15

## Test Framework

**Runner:**
- Not configured; no test framework present in project
- No jest.config.js, vitest.config.js, or similar test runner configuration
- `package.json` contains no test-related devDependencies

**Assertion Library:**
- None in use

**Run Commands:**
```bash
npm test              # Not defined in package.json scripts
npm run test:watch   # Not defined
npm run test:coverage # Not defined
```

## Test File Organization

**Status:** No test files present in codebase

**Search Results:**
- No files matching `.test.ts`, `.test.tsx`, `.spec.ts`, or `.spec.tsx` patterns
- No `__tests__`, `tests`, or `test` directories
- Testing-related manual scripts exist at root (`test-claude.ts`, `test-node-spawn.ts`) but these are integration/manual test helpers, not unit tests

## Test Structure

**Currently Absent** — The codebase lacks automated unit/integration tests. Manual testing approach:

- `test-claude.ts` (1171 bytes): Manual test script for Claude interaction
- `test-node-spawn.ts` (1231 bytes): Manual spawning and node process testing

These are ad-hoc scripts, not part of a testing framework.

## Mocking

**Framework:** None configured

**Current Approach:**
- No mocking framework (Jest mocks, Vitest mocks, or Sinon) in dependencies
- Database calls use actual Prisma client against dev database (`dev.db`)
- External API calls (GitHub) made with real authentication tokens during development
- Client components tested manually in browser

## Fixtures and Factories

**Test Data:**
- No centralized test data or fixtures
- Hardcoded values used in component examples

**Data Patterns Observed:**
- Language colors defined inline: `src/components/dashboard/repo-card.tsx` lines 9-32
  ```typescript
  const languageColors: Record<string, string> = {
    TypeScript: "#3178c6",
    JavaScript: "#f1e05a",
    Python: "#3572A5",
    // ... etc
  };
  ```
- Source config constants defined inline: `src/components/dashboard/repo-card.tsx` lines 35-39
  ```typescript
  const sourceConfig = {
    star: { icon: Star, label: "Starred", color: "#ff2d95" },
    fork: { icon: GitFork, label: "Forked", color: "#b44dff" },
    manual: { icon: Tag, label: "Manual", color: "#00f0ff" },
  };
  ```

**Location:** No centralized fixtures directory; constants co-located with components

## Coverage

**Requirements:** None enforced

**View Coverage:** Not available (no test runner configured)

## Test Types

**Unit Tests:**
- Not implemented
- Would be candidates for testing:
  - Utility functions: `formatCount()`, `formatTimeAgo()` in `src/components/dashboard/repo-card.tsx`
  - Search query builder: `buildSearchQueries()` in `src/lib/scout-ai.ts`
  - GitHub API helpers: `parseNextPageUrl()`, `githubFetch()` in `src/lib/github.ts`

**Integration Tests:**
- Not implemented
- Manual testing of API endpoints via curl/Postman or browser network tab
- Database integration tested through manual page navigation and data verification

**E2E Tests:**
- Not implemented
- Manual browser-based testing of user workflows (dashboard navigation, repo search, collection management)

## Common Patterns

**Error Handling in Client Code:**
```typescript
// From src/components/scout/scout-chat.tsx (lines 78-88)
async function fetchSessions() {
  try {
    const res = await fetch("/api/chat");
    if (res.ok) {
      const data = await res.json();
      setSessions(data);
    }
  } catch (err) {
    console.error("Failed to fetch sessions:", err);
  }
}
```

**Error Handling in API Routes:**
```typescript
// From src/app/api/collections/route.ts (lines 13-37)
try {
  const collections = await prisma.collection.findMany({
    where: { userId: session.user.id },
    include: { _count: { select: { repoCollections: true } } },
    orderBy: { updatedAt: "desc" },
  });
  const result = collections.map((col) => ({
    ...col,
    repoCount: col._count.repoCollections,
  }));
  return NextResponse.json(result);
} catch (error) {
  console.error("GET /api/collections error:", error);
  return NextResponse.json(
    { error: "Internal server error" },
    { status: 500 }
  );
}
```

**Async State Management in Components:**
```typescript
// From src/app/(dashboard)/dashboard-client.tsx (lines 25-60)
const filteredRepos = useMemo(() => {
  let result = initialRepos;

  if (search.trim()) {
    const q = search.toLowerCase();
    result = result.filter(
      (r) => r.name.toLowerCase().includes(q) ||
             r.owner.toLowerCase().includes(q) ||
             r.description?.toLowerCase().includes(q) ||
             r.language?.toLowerCase().includes(q)
    );
  }

  for (const filter of filters) {
    // Apply filter logic
  }

  return result;
}, [search, filters, initialRepos]);
```

## Recommendations for Testing Implementation

**Next Steps (if testing is prioritized):**

1. **Install Test Framework:**
   ```bash
   npm install --save-dev vitest @testing-library/react @testing-library/jest-dom
   ```

2. **Key Areas to Test:**
   - Utility functions in `src/lib/` (github.ts, scout-ai.ts, auth.ts)
   - API route handlers in `src/app/api/`
   - Component rendering with different props (RepoCard, SearchBar, FilterChips)
   - Authentication flow and authorization checks

3. **Test File Locations (proposed):**
   - `src/lib/__tests__/github.test.ts`
   - `src/lib/__tests__/scout-ai.test.ts`
   - `src/components/__tests__/dashboard/repo-card.test.tsx`
   - `src/app/api/__tests__/collections.test.ts`

4. **Mocking Strategy:**
   - Mock Prisma client with `@testing-library/jest-dom`
   - Mock fetch calls for GitHub API
   - Mock Next.js auth session in API route tests

---

*Testing analysis: 2026-03-15*
