# Search & Navigation Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a command palette (Ctrl+K), global search with faceted results, enhanced trending/explore pages, markdown rendering upgrades, and keyboard shortcuts.

**Architecture:** Command palette is a global overlay in the root layout. Search is a new dashboard page with tabbed results. Trending/explore extend existing pages. Keyboard shortcuts handled by a global event listener.

**Tech Stack:** cmdk (command palette), mermaid (diagram rendering), katex (math rendering), TanStack Query (search state), nuqs (URL filter state)

**Spec:** `docs/superpowers/specs/2026-03-20-github-frontend-proxy-phase1-design.md` (Section 6)

**Depends on:** Core Platform plan (Sub-project 0) must be completed first.

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `src/components/command-palette/command-palette.tsx` | Main cmdk palette component |
| `src/components/command-palette/palette-provider.tsx` | Global state + keyboard binding for palette |
| `src/components/command-palette/search-results.tsx` | Live search result items in palette |
| `src/components/layout/search-bar.tsx` | Context-aware search input in top nav |
| `src/components/layout/keyboard-shortcuts-modal.tsx` | Help modal showing all shortcuts |
| `src/components/markdown/enhanced-markdown.tsx` | Markdown renderer with Mermaid + KaTeX |
| `src/app/(dashboard)/search/page.tsx` | Global search results page |
| `src/app/(dashboard)/search/search-client.tsx` | Client component for search interaction |
| `src/app/(dashboard)/explore/page.tsx` | Explore/topics page |
| `src/hooks/use-search.ts` | TanStack Query hooks for GitHub search |
| `src/hooks/use-keyboard-shortcuts.ts` | Global keyboard shortcut handler |

### Modified Files

| File | Changes |
|------|---------|
| `package.json` | Add cmdk, mermaid, katex |
| `src/app/layout.tsx` | Add PaletteProvider and KeyboardShortcuts |
| `src/components/layout/app-shell.tsx` | Add search bar to header |
| `src/app/(dashboard)/trending/page.tsx` | Add spoken language filter |

---

## Chunk 1: Dependencies and Command Palette

### Task 1: Install Dependencies

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install packages**

```bash
cd E:/Projects/tp1
npm install cmdk mermaid katex
npm install --save-dev @types/katex
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add cmdk, mermaid, and katex for search and markdown features"
```

---

### Task 2: Create Keyboard Shortcuts Hook

**Files:**
- Create: `src/hooks/use-keyboard-shortcuts.ts`

- [ ] **Step 1: Create the hook**

```ts
// src/hooks/use-keyboard-shortcuts.ts
"use client";

import { useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";

interface ShortcutMap {
  [key: string]: () => void;
}

export function useKeyboardShortcuts(onPaletteToggle: () => void) {
  const router = useRouter();
  const pendingChord = useRef<string | null>(null);
  const chordTimeout = useRef<NodeJS.Timeout | null>(null);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // Skip when focused in input/textarea/contenteditable
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.contentEditable === "true"
      ) {
        // Exception: Escape always works
        if (e.key === "Escape") {
          target.blur();
          return;
        }
        return;
      }

      // Ctrl+K / Cmd+K — command palette
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        onPaletteToggle();
        return;
      }

      // ? — help modal
      if (e.key === "?" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        document.dispatchEvent(new CustomEvent("toggle-shortcuts-modal"));
        return;
      }

      // / — focus search bar
      if (e.key === "/" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        const searchInput = document.querySelector<HTMLInputElement>(
          "[data-search-bar]"
        );
        searchInput?.focus();
        return;
      }

      // Escape — close overlays
      if (e.key === "Escape") {
        document.dispatchEvent(new CustomEvent("close-overlay"));
        return;
      }

      // Chord shortcuts: g+d, g+t, g+s
      if (e.key === "g" && !e.metaKey && !e.ctrlKey) {
        pendingChord.current = "g";
        if (chordTimeout.current) clearTimeout(chordTimeout.current);
        chordTimeout.current = setTimeout(() => {
          pendingChord.current = null;
        }, 500);
        return;
      }

      if (pendingChord.current === "g") {
        pendingChord.current = null;
        if (chordTimeout.current) clearTimeout(chordTimeout.current);

        const chords: ShortcutMap = {
          d: () => router.push("/"),
          t: () => router.push("/trending"),
          s: () => router.push("/scout"),
        };

        if (chords[e.key]) {
          e.preventDefault();
          chords[e.key]();
        }
      }
    },
    [onPaletteToggle, router]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
}
```

- [ ] **Step 2: Commit**

```bash
git add src/hooks/use-keyboard-shortcuts.ts
git commit -m "feat: add global keyboard shortcuts hook with chord support"
```

---

### Task 3: Create Command Palette

**Files:**
- Create: `src/components/command-palette/command-palette.tsx`
- Create: `src/components/command-palette/palette-provider.tsx`

- [ ] **Step 1: Create the palette component**

```tsx
// src/components/command-palette/command-palette.tsx
"use client";

import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { Search, Hash, AtSign, Slash, ChevronRight, Folder, FileCode } from "lucide-react";
import { useDashboardStore } from "@/stores/dashboard-store";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const recentItems = useDashboardStore((s) => s.recentItems);

  // Reset query when closing
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  function navigate(href: string) {
    router.push(href);
    onOpenChange(false);
  }

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command Palette"
      className="fixed inset-0 z-50"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        onClick={() => onOpenChange(false)}
      />

      {/* Palette */}
      <div className="fixed top-[15%] left-1/2 -translate-x-1/2 w-full max-w-xl z-50">
        <div className="bg-[#16162a] border border-[#2a2a3a] rounded-xl shadow-2xl shadow-[#00f0ff]/5 overflow-hidden">
          <div className="flex items-center gap-3 px-4 border-b border-[#2a2a3a]">
            <Search size={18} className="text-[#8888aa]" />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder="Search or type a command..."
              className="w-full py-4 bg-transparent text-[#e0e0ff] placeholder-[#555570] outline-none text-sm"
            />
            <kbd className="text-xs text-[#555570] bg-[#0a0a14] px-1.5 py-0.5 rounded border border-[#2a2a3a]">
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-80 overflow-auto p-2">
            <Command.Empty className="py-6 text-center text-sm text-[#555570]">
              No results found.
            </Command.Empty>

            {/* Recent Items */}
            {!query && recentItems.length > 0 && (
              <Command.Group heading="Recent" className="text-xs text-[#555570] px-2 py-1.5">
                {recentItems.slice(0, 5).map((item) => (
                  <Command.Item
                    key={item.href}
                    value={item.label}
                    onSelect={() => navigate(item.href)}
                    className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#e0e0ff] cursor-pointer data-[selected=true]:bg-[#1a1a3a]"
                  >
                    {item.type === "repo" ? (
                      <Folder size={16} className="text-[#00f0ff]" />
                    ) : (
                      <FileCode size={16} className="text-[#b44dff]" />
                    )}
                    {item.label}
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {/* Quick Navigation */}
            <Command.Group heading="Navigation" className="text-xs text-[#555570] px-2 py-1.5">
              {[
                { label: "Dashboard", href: "/" },
                { label: "Trending", href: "/trending" },
                { label: "Scout", href: "/scout" },
                { label: "Collections", href: "/collections" },
                { label: "Projects", href: "/projects" },
                { label: "Tags", href: "/tags" },
                { label: "Settings", href: "/settings" },
              ].map((item) => (
                <Command.Item
                  key={item.href}
                  value={item.label}
                  onSelect={() => navigate(item.href)}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#e0e0ff] cursor-pointer data-[selected=true]:bg-[#1a1a3a]"
                >
                  <ChevronRight size={14} className="text-[#8888aa]" />
                  {item.label}
                </Command.Item>
              ))}
            </Command.Group>

            {/* Search hint */}
            {query && (
              <Command.Group heading="Search" className="text-xs text-[#555570] px-2 py-1.5">
                <Command.Item
                  value={`search-${query}`}
                  onSelect={() => navigate(`/search?q=${encodeURIComponent(query)}`)}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#e0e0ff] cursor-pointer data-[selected=true]:bg-[#1a1a3a]"
                >
                  <Search size={14} className="text-[#00f0ff]" />
                  Search for &ldquo;{query}&rdquo;
                </Command.Item>
              </Command.Group>
            )}
          </Command.List>

          {/* Footer */}
          <div className="flex items-center gap-4 px-4 py-2 border-t border-[#2a2a3a] text-xs text-[#555570]">
            <span><kbd className="px-1 bg-[#0a0a14] rounded">#</kbd> Issues</span>
            <span><kbd className="px-1 bg-[#0a0a14] rounded">@</kbd> Users</span>
            <span><kbd className="px-1 bg-[#0a0a14] rounded">/</kbd> Files</span>
            <span><kbd className="px-1 bg-[#0a0a14] rounded">&gt;</kbd> Commands</span>
          </div>
        </div>
      </div>
    </Command.Dialog>
  );
}
```

- [ ] **Step 2: Create the palette provider**

```tsx
// src/components/command-palette/palette-provider.tsx
"use client";

import { useState, useCallback } from "react";
import { CommandPalette } from "./command-palette";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";

export function PaletteProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  const toggle = useCallback(() => setOpen((prev) => !prev), []);

  useKeyboardShortcuts(toggle);

  return (
    <>
      {children}
      <CommandPalette open={open} onOpenChange={setOpen} />
    </>
  );
}
```

- [ ] **Step 3: Add PaletteProvider to root layout**

In `src/app/layout.tsx`, import and wrap:

```ts
import { PaletteProvider } from "@/components/command-palette/palette-provider";
```

Update the body:

```tsx
<AuthSessionProvider>
  <QueryProvider>
    <PaletteProvider>{children}</PaletteProvider>
  </QueryProvider>
</AuthSessionProvider>
```

- [ ] **Step 4: Test**

```bash
npm run dev
```

Press `Ctrl+K`. Palette should open. Type to filter. Press `Escape` to close. Test chord shortcuts: `g` then `d` should go to dashboard.

- [ ] **Step 5: Verify build**

```bash
npm run build
```

- [ ] **Step 6: Commit**

```bash
git add src/components/command-palette/ src/app/layout.tsx
git commit -m "feat: add command palette with cmdk, keyboard shortcuts, and recent items"
```

---

## Chunk 2: Global Search

### Task 4: Create Search Hooks

**Files:**
- Create: `src/hooks/use-search.ts`

- [ ] **Step 1: Create search hooks for each result type**

```ts
// src/hooks/use-search.ts
"use client";

import { useQuery } from "@tanstack/react-query";

interface SearchOptions {
  query: string;
  page?: number;
  perPage?: number;
}

async function searchGitHub(endpoint: string, q: string, page: number, perPage: number) {
  const params = new URLSearchParams({
    q,
    page: String(page),
    per_page: String(perPage),
  });
  const res = await fetch(`/api/search?endpoint=${endpoint}&${params}`);
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);
  return res.json();
}

export function useSearchRepos({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({
    queryKey: ["search", "repos", query, page],
    queryFn: () => searchGitHub("repositories", query, page, perPage),
    enabled: query.length > 0,
    staleTime: 5 * 60 * 1000,
  });
}

export function useSearchCode({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({
    queryKey: ["search", "code", query, page],
    queryFn: () => searchGitHub("code", query, page, perPage),
    enabled: query.length > 0,
    staleTime: 5 * 60 * 1000,
  });
}

export function useSearchIssues({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({
    queryKey: ["search", "issues", query, page],
    queryFn: () => searchGitHub("issues", `${query} type:issue`, page, perPage),
    enabled: query.length > 0,
    staleTime: 2 * 60 * 1000,
  });
}

export function useSearchPRs({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({
    queryKey: ["search", "prs", query, page],
    queryFn: () => searchGitHub("issues", `${query} type:pr`, page, perPage),
    enabled: query.length > 0,
    staleTime: 2 * 60 * 1000,
  });
}

export function useSearchUsers({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({
    queryKey: ["search", "users", query, page],
    queryFn: () => searchGitHub("users", query, page, perPage),
    enabled: query.length > 0,
    staleTime: 5 * 60 * 1000,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/hooks/use-search.ts
git commit -m "feat: add TanStack Query hooks for GitHub search endpoints"
```

---

### Task 5: Create Search API Proxy Route

**Files:**
- Create: `src/app/api/search/route.ts`

- [ ] **Step 1: Create the proxy route**

```ts
// src/app/api/search/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

const VALID_ENDPOINTS = ["repositories", "code", "issues", "users", "commits"];

export const GET = withGitHubSession(async (req, octokit) => {
  const endpoint = req.nextUrl.searchParams.get("endpoint");
  const q = req.nextUrl.searchParams.get("q");
  const page = req.nextUrl.searchParams.get("page") || "1";
  const perPage = req.nextUrl.searchParams.get("per_page") || "20";

  if (!endpoint || !VALID_ENDPOINTS.includes(endpoint)) {
    return NextResponse.json(
      { error: `Invalid endpoint. Must be one of: ${VALID_ENDPOINTS.join(", ")}` },
      { status: 400 }
    );
  }

  if (!q) {
    return NextResponse.json({ error: "q parameter required" }, { status: 400 });
  }

  try {
    const response = await octokit.request("GET /search/{endpoint}", {
      endpoint,
      q,
      page: parseInt(page, 10),
      per_page: parseInt(perPage, 10),
    });

    return NextResponse.json({
      totalCount: response.data.total_count,
      incompleteResults: response.data.incomplete_results,
      items: response.data.items,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 422) {
      return NextResponse.json({ error: "Invalid search query" }, { status: 422 });
    }
    if (status === 403) {
      return NextResponse.json({ error: "Search rate limit exceeded" }, { status: 429 });
    }
    throw error;
  }
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/search/route.ts
git commit -m "feat: add /api/search proxy route for GitHub search endpoints"
```

---

### Task 6: Create Global Search Page

**Files:**
- Create: `src/app/(dashboard)/search/page.tsx`
- Create: `src/app/(dashboard)/search/search-client.tsx`

- [ ] **Step 1: Create the server page wrapper**

```tsx
// src/app/(dashboard)/search/page.tsx
import { SearchClient } from "./search-client";

export default function SearchPage() {
  return <SearchClient />;
}
```

- [ ] **Step 2: Create the client search component**

```tsx
// src/app/(dashboard)/search/search-client.tsx
"use client";

import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useSearchRepos, useSearchIssues, useSearchPRs, useSearchUsers } from "@/hooks/use-search";

const TABS = [
  { key: "repos", label: "Repositories" },
  { key: "issues", label: "Issues" },
  { key: "prs", label: "Pull Requests" },
  { key: "users", label: "Users" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export function SearchClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialQuery = searchParams.get("q") || "";
  const initialType = (searchParams.get("type") as TabKey) || "repos";

  const [query, setQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<TabKey>(initialType);
  const [page, setPage] = useState(1);

  const searchOpts = { query: initialQuery, page };
  const repos = useSearchRepos({ ...searchOpts });
  const issues = useSearchIssues({ ...searchOpts });
  const prs = useSearchPRs({ ...searchOpts });
  const users = useSearchUsers({ ...searchOpts });

  const resultMap = { repos, issues, prs, users };
  const activeResult = resultMap[activeTab];

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    router.push(`/search?q=${encodeURIComponent(query)}&type=${activeTab}`);
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <form onSubmit={handleSearch} className="mb-6">
        <div className="flex items-center gap-3 bg-[#16162a] border border-[#2a2a3a] rounded-lg px-4 py-3">
          <Search size={20} className="text-[#8888aa]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search GitHub..."
            className="flex-1 bg-transparent text-[#e0e0ff] placeholder-[#555570] outline-none"
            data-search-bar
          />
          <button
            type="submit"
            className="px-4 py-1.5 bg-[#00f0ff] text-[#0a0a14] rounded font-semibold text-sm hover:opacity-90"
          >
            Search
          </button>
        </div>
      </form>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-[#2a2a3a]">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => { setActiveTab(tab.key); setPage(1); }}
            className={`px-4 py-2 text-sm -mb-px border-b-2 transition-colors ${
              activeTab === tab.key
                ? "border-[#00f0ff] text-[#00f0ff]"
                : "border-transparent text-[#8888aa] hover:text-[#e0e0ff]"
            }`}
          >
            {tab.label}
            {activeResult?.data?.totalCount !== undefined && activeTab === tab.key && (
              <span className="ml-1.5 text-xs text-[#555570]">
                ({activeResult.data.totalCount.toLocaleString()})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Results */}
      {activeResult?.isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-20 bg-[#16162a] rounded-lg animate-pulse" />
          ))}
        </div>
      )}

      {activeResult?.error && (
        <div className="text-[#ff2d95] text-center py-8">
          Search failed. Please try again.
        </div>
      )}

      {activeResult?.data?.items && (
        <div className="space-y-3">
          {activeResult.data.items.map((item: Record<string, unknown>, i: number) => (
            <a
              key={i}
              href={item.html_url as string}
              target="_blank"
              rel="noopener noreferrer"
              className="block p-4 bg-[#12121f] border border-[#2a2a3a] rounded-lg hover:border-[#00f0ff]/30 transition-colors"
            >
              <h3 className="text-[#00f0ff] font-semibold text-sm">
                {(item.full_name || item.login || item.title || "Untitled") as string}
              </h3>
              {item.description && (
                <p className="text-[#8888aa] text-sm mt-1 line-clamp-2">
                  {item.description as string}
                </p>
              )}
            </a>
          ))}

          {activeResult.data.totalCount > 1000 && (
            <p className="text-sm text-[#ff6e27] text-center py-2">
              GitHub limits search results to 1,000 items. Try narrowing your query.
            </p>
          )}
        </div>
      )}

      {/* Pagination */}
      {activeResult?.data?.items?.length > 0 && (
        <div className="flex justify-center gap-3 mt-6">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-4 py-2 text-sm bg-[#16162a] border border-[#2a2a3a] rounded disabled:opacity-30 text-[#e0e0ff] hover:border-[#00f0ff]/30"
          >
            Previous
          </button>
          <span className="px-4 py-2 text-sm text-[#8888aa]">Page {page}</span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={!activeResult.data.items.length}
            className="px-4 py-2 text-sm bg-[#16162a] border border-[#2a2a3a] rounded disabled:opacity-30 text-[#e0e0ff] hover:border-[#00f0ff]/30"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Test**

```bash
npm run dev
```

Navigate to `http://localhost:6809/search?q=react`. Should show tabbed search results.

- [ ] **Step 4: Commit**

```bash
git add src/app/\(dashboard\)/search/ src/hooks/use-search.ts src/app/api/search/
git commit -m "feat: add global search page with tabbed results and pagination"
```

---

## Chunk 3: Enhanced Markdown, Trending, and Keyboard Shortcuts

### Task 7: Create Enhanced Markdown Renderer

**Files:**
- Create: `src/components/markdown/enhanced-markdown.tsx`

- [ ] **Step 1: Create the component**

```tsx
// src/components/markdown/enhanced-markdown.tsx
"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

interface EnhancedMarkdownProps {
  content: string;
  className?: string;
}

// Lazy load Mermaid
function MermaidBlock({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    import("mermaid").then((mod) => {
      mod.default.initialize({
        startOnLoad: false,
        theme: "dark",
        themeVariables: {
          primaryColor: "#16162a",
          primaryTextColor: "#e0e0ff",
          primaryBorderColor: "#00f0ff",
          lineColor: "#8888aa",
          secondaryColor: "#1a1a3a",
          tertiaryColor: "#0a0a14",
        },
      });
      const id = `mermaid-${Math.random().toString(36).slice(2)}`;
      mod.default.render(id, code).then(({ svg }) => {
        if (!cancelled) setSvg(svg);
      }).catch(() => {
        if (!cancelled) setSvg(`<pre class="text-red-400">${code}</pre>`);
      });
    });
    return () => { cancelled = true; };
  }, [code]);

  return (
    <div
      ref={ref}
      className="my-4 flex justify-center"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

// Lazy load KaTeX
function MathBlock({ math, inline }: { math: string; inline: boolean }) {
  const [html, setHtml] = useState("");

  useEffect(() => {
    import("katex").then((mod) => {
      try {
        setHtml(
          mod.default.renderToString(math, {
            displayMode: !inline,
            throwOnError: false,
          })
        );
      } catch {
        setHtml(`<code>${math}</code>`);
      }
    });
  }, [math, inline]);

  if (inline) {
    return <span dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return <div className="my-4 text-center" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function EnhancedMarkdown({ content, className }: EnhancedMarkdownProps) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeRaw, rehypeSanitize]}
      className={className}
      components={{
        code({ className: codeClassName, children, ...props }) {
          const match = /language-(\w+)/.exec(codeClassName || "");
          const lang = match?.[1];
          const codeStr = String(children).replace(/\n$/, "");

          // Mermaid diagrams
          if (lang === "mermaid") {
            return <MermaidBlock code={codeStr} />;
          }

          // Inline code
          if (!lang) {
            return (
              <code
                className="px-1.5 py-0.5 bg-[#1a1a3a] rounded text-[#ff2d95] text-sm"
                {...props}
              >
                {children}
              </code>
            );
          }

          // Code blocks (fenced)
          return (
            <code className={codeClassName} {...props}>
              {children}
            </code>
          );
        },
        // GitHub alert blockquotes
        blockquote({ children, ...props }) {
          const text = String(children);
          const alertMatch = text.match(
            /\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/
          );
          if (alertMatch) {
            const type = alertMatch[1];
            const colors: Record<string, string> = {
              NOTE: "#00f0ff",
              TIP: "#39ff14",
              IMPORTANT: "#b44dff",
              WARNING: "#ff6e27",
              CAUTION: "#ff2d95",
            };
            const color = colors[type] || "#8888aa";
            return (
              <div
                className="my-4 p-4 rounded-lg border-l-4"
                style={{ borderColor: color, backgroundColor: `${color}10` }}
              >
                <p className="font-semibold text-sm mb-1" style={{ color }}>
                  {type}
                </p>
                <div className="text-[#e0e0ff] text-sm">{children}</div>
              </div>
            );
          }
          return <blockquote {...props}>{children}</blockquote>;
        },
      }}
    />
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/markdown/enhanced-markdown.tsx
git commit -m "feat: add enhanced markdown renderer with Mermaid diagrams, KaTeX math, and GitHub alerts"
```

---

### Task 8: Create Keyboard Shortcuts Help Modal

**Files:**
- Create: `src/components/layout/keyboard-shortcuts-modal.tsx`

- [ ] **Step 1: Create the modal**

```tsx
// src/components/layout/keyboard-shortcuts-modal.tsx
"use client";

import { useState, useEffect } from "react";
import { X } from "lucide-react";

const SHORTCUTS = [
  { keys: ["Ctrl", "K"], description: "Open command palette" },
  { keys: ["?"], description: "Show this help" },
  { keys: ["/"], description: "Focus search bar" },
  { keys: ["g", "d"], description: "Go to dashboard" },
  { keys: ["g", "t"], description: "Go to trending" },
  { keys: ["g", "s"], description: "Go to scout" },
  { keys: ["Esc"], description: "Close overlay / modal" },
];

export function KeyboardShortcutsModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function handler() {
      setOpen((prev) => !prev);
    }
    document.addEventListener("toggle-shortcuts-modal", handler);
    return () => document.removeEventListener("toggle-shortcuts-modal", handler);
  }, []);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="fixed inset-0 bg-black/60" onClick={() => setOpen(false)} />
      <div className="relative bg-[#16162a] border border-[#2a2a3a] rounded-xl p-6 max-w-md w-full shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-[#e0e0ff]">Keyboard Shortcuts</h2>
          <button
            onClick={() => setOpen(false)}
            className="text-[#8888aa] hover:text-[#e0e0ff]"
          >
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3">
          {SHORTCUTS.map((s) => (
            <div key={s.description} className="flex items-center justify-between">
              <span className="text-sm text-[#8888aa]">{s.description}</span>
              <div className="flex gap-1">
                {s.keys.map((key) => (
                  <kbd
                    key={key}
                    className="px-2 py-0.5 text-xs bg-[#0a0a14] border border-[#2a2a3a] rounded text-[#e0e0ff] font-mono"
                  >
                    {key}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Add to root layout**

In `src/app/layout.tsx`, import and add inside the PaletteProvider:

```tsx
import { KeyboardShortcutsModal } from "@/components/layout/keyboard-shortcuts-modal";
```

```tsx
<PaletteProvider>
  {children}
  <KeyboardShortcutsModal />
</PaletteProvider>
```

- [ ] **Step 3: Test**

Press `?` on any page. Modal should appear.

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/keyboard-shortcuts-modal.tsx src/app/layout.tsx
git commit -m "feat: add keyboard shortcuts help modal triggered by ? key"
```

---

### Task 9: Add Search Bar to App Shell Header

**Files:**
- Create: `src/components/layout/search-bar.tsx`
- Modify: `src/components/layout/app-shell.tsx`

- [ ] **Step 1: Create the search bar component**

A compact search input that opens the command palette on click or navigates to `/search` on submit.

```tsx
// src/components/layout/search-bar.tsx
"use client";

import { Search } from "lucide-react";

export function SearchBar() {
  function handleClick() {
    // Trigger the command palette
    const event = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      bubbles: true,
    });
    document.dispatchEvent(event);
  }

  return (
    <button
      onClick={handleClick}
      className="flex items-center gap-2 px-3 py-1.5 bg-[#0a0a14] border border-[#2a2a3a] rounded-lg text-sm text-[#555570] hover:border-[#00f0ff]/30 transition-colors w-64"
    >
      <Search size={14} />
      <span className="flex-1 text-left">Search or jump to...</span>
      <kbd className="text-xs bg-[#16162a] px-1.5 py-0.5 rounded border border-[#2a2a3a]">
        /
      </kbd>
    </button>
  );
}
```

- [ ] **Step 2: Add search bar to app-shell header**

Modify `src/components/layout/app-shell.tsx` to include the SearchBar in the header/top nav area.

- [ ] **Step 3: Test and commit**

```bash
git add src/components/layout/search-bar.tsx src/components/layout/app-shell.tsx
git commit -m "feat: add search bar to dashboard header that opens command palette"
```

---

## Verification Checklist

- [ ] `npm run build` passes
- [ ] `Ctrl+K` opens command palette on any page
- [ ] Command palette shows recent items and navigation links
- [ ] Typing in palette shows "Search for X" option
- [ ] `?` opens keyboard shortcuts modal
- [ ] `g` then `d` navigates to dashboard
- [ ] `/` focuses search bar
- [ ] Search page at `/search?q=react` shows tabbed results
- [ ] Tabs switch between Repositories, Issues, PRs, Users
- [ ] Pagination works on search results
- [ ] Enhanced markdown renders Mermaid diagrams (test with a repo that has mermaid in README)
- [ ] Search bar in app shell header opens command palette on click
- [ ] All existing features still work (dashboard, collections, projects, trending, scout)
