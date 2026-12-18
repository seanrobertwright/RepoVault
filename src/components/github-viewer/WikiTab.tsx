"use client";

import { useState, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { BookOpen, ExternalLink, FileText } from "lucide-react";
import type { Wiki } from "@/generated/api-types";
import { skeletonWidth } from "@/lib/skeleton-width";

const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames || []),
    "summary", "details", "div", "span", "p", "br", "hr",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "ul", "ol", "li", "dl", "dt", "dd",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    "blockquote", "pre", "code", "em", "strong", "del", "ins",
    "a", "img", "picture", "source", "sub", "sup",
  ],
  attributes: {
    ...defaultSchema.attributes,
    img: ["src", "alt", "width", "height", "loading"],
    a: ["href", "title", "target", "rel"],
    code: ["className"],
    td: ["align", "valign", "colSpan", "rowSpan"],
    th: ["align", "valign", "colSpan", "rowSpan"],
  },
};

interface WikiPage {
  name: string;
  path: string;
}

interface WikiTabProps {
  owner: string;
  name: string;
}

export function WikiTab({ owner, name }: WikiTabProps) {
  const [pages, setPages] = useState<WikiPage[]>([]);
  const [hasWiki, setHasWiki] = useState(true);
  const [loadingPages, setLoadingPages] = useState(true);
  const [selectedPage, setSelectedPage] = useState<string | null>(null);
  const [pageContent, setPageContent] = useState<string | null>(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch page list
  useEffect(() => {
    let cancelled = false;
    async function fetchPages() {
      setLoadingPages(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/github/wiki?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`
        );
        if (!res.ok) throw new Error("Failed to load wiki");
        const data: Wiki = await res.json();
        if (cancelled) return;
        setPages(data.pages || []);
        setHasWiki(data.hasWiki !== false);

        // Auto-select Home or first page
        if (data.pages && data.pages.length > 0) {
          const home = data.pages.find(
            (p: WikiPage) => p.name.toLowerCase() === "home"
          );
          setSelectedPage(home ? home.name : data.pages[0].name);
        }
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load wiki");
      } finally {
        if (!cancelled) setLoadingPages(false);
      }
    }
    fetchPages();
    return () => {
      cancelled = true;
    };
  }, [owner, name]);

  // Fetch selected page content
  useEffect(() => {
    let cancelled = false;
    async function fetchPageContent(pageName: string) {
      setLoadingContent(true);
      setPageContent(null);
      try {
        const res = await fetch(
          `/api/github/wiki?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}&page=${encodeURIComponent(pageName)}`
        );
        if (!res.ok) throw new Error("Failed to load page");
        const data: Wiki = await res.json();
        if (!cancelled) setPageContent(data.content ?? null);
      } catch {
        if (!cancelled) setPageContent("*Failed to load this page.*");
      } finally {
        if (!cancelled) setLoadingContent(false);
      }
    }
    if (selectedPage) fetchPageContent(selectedPage);
    return () => {
      cancelled = true;
    };
  }, [owner, name, selectedPage]);

  // Handle wiki-internal links
  const handleWikiLink = useCallback(
    (pageName: string) => {
      // Check if the page exists in the page list
      const exists = pages.find(
        (p) => p.name.toLowerCase() === pageName.toLowerCase()
      );
      if (exists) {
        setSelectedPage(exists.name);
      } else {
        // Try exact match
        setSelectedPage(pageName);
      }
    },
    [pages]
  );

  // Pre-process content to convert [[WikiLink]] syntax
  const processedContent = pageContent
    ? pageContent.replace(
        /\[\[([^\]]+)\]\]/g,
        (_, linkText: string) => {
          const parts = linkText.split("|");
          const page = parts[parts.length - 1].trim();
          const display = parts[0].trim();
          return `[${display}](wiki:${page})`;
        }
      )
    : null;

  if (loadingPages) {
    return (
      <div className="flex h-full">
        {/* Sidebar skeleton */}
        <div className="w-[200px] shrink-0 border-r border-border p-3">
          {[...Array(8)].map((_, i) => (
            <div
              key={i}
              className="h-7 bg-card rounded animate-pulse mb-2"
              style={{ width: `${skeletonWidth(i, 50, 90)}%`, animationDelay: `${i * 0.05}s` }}
            />
          ))}
        </div>
        {/* Content skeleton */}
        <div className="flex-1 p-6">
          <div className="h-8 w-48 bg-card rounded animate-pulse mb-6" />
          {[...Array(10)].map((_, i) => (
            <div
              key={i}
              className="h-4 bg-card rounded animate-pulse mb-3"
              style={{ width: `${skeletonWidth(i, 40, 95)}%`, animationDelay: `${i * 0.05}s` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
          {error}
        </div>
      </div>
    );
  }

  if (!hasWiki || pages.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center px-6">
        <BookOpen className="w-10 h-10 text-muted-foreground/40 mb-3" />
        <p className="text-muted-foreground text-sm font-medium mb-2">
          This repository doesn&apos;t have a wiki
        </p>
        <a
          href={`https://github.com/${owner}/${name}/wiki`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-primary hover:text-primary/80 inline-flex items-center gap-1.5 transition-colors"
        >
          <ExternalLink className="w-3 h-3" />
          Create one on GitHub
        </a>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      {/* Page list sidebar */}
      <div className="w-[200px] shrink-0 border-r border-border overflow-y-auto">
        <div className="p-3">
          <h3 className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 px-2">
            Pages
          </h3>
          <div className="space-y-0.5">
            {pages.map((page) => (
              <button
                key={page.name}
                onClick={() => setSelectedPage(page.name)}
                className={`w-full text-left text-sm px-2 py-1.5 rounded-lg transition-all truncate ${
                  selectedPage === page.name
                    ? "bg-primary/10 text-primary font-medium"
                    : "text-foreground/70 hover:text-foreground hover:bg-card/50"
                }`}
                title={page.name}
              >
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="w-3 h-3 shrink-0" />
                  {page.name.replace(/-/g, " ")}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Page content */}
      <div className="flex-1 overflow-y-auto p-6">
        {loadingContent ? (
          <div>
            <div className="h-8 w-48 bg-card rounded animate-pulse mb-6" />
            {[...Array(10)].map((_, i) => (
              <div
                key={i}
                className="h-4 bg-card rounded animate-pulse mb-3"
                style={{ width: `${skeletonWidth(i, 40, 95)}%`, animationDelay: `${i * 0.05}s` }}
              />
            ))}
          </div>
        ) : processedContent ? (
          <div className="wiki-content">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema]]}
              components={{
                h1: ({ children }) => (
                  <h1
                    className="text-2xl font-bold text-foreground mb-4 mt-6 first:mt-0 pb-2 border-b border-border"
                    style={{ textShadow: "var(--glow-muted)" }}
                  >
                    {children}
                  </h1>
                ),
                h2: ({ children }) => (
                  <h2
                    className="text-xl font-bold text-foreground mb-3 mt-6 pb-2 border-b border-border/60"
                    style={{ textShadow: "var(--glow-muted)" }}
                  >
                    {children}
                  </h2>
                ),
                h3: ({ children }) => (
                  <h3 className="text-lg font-semibold text-foreground mb-2 mt-5">{children}</h3>
                ),
                h4: ({ children }) => (
                  <h4 className="text-base font-semibold text-foreground mb-2 mt-4">{children}</h4>
                ),
                p: ({ children }) => (
                  <p className="text-sm text-foreground/85 leading-relaxed mb-4">{children}</p>
                ),
                a: ({ href, children }) => {
                  // Handle wiki: internal links
                  if (href?.startsWith("wiki:")) {
                    const pageName = href.slice(5);
                    return (
                      <button
                        onClick={() => handleWikiLink(pageName)}
                        className="text-primary hover:text-primary/80 underline underline-offset-2 transition-colors cursor-pointer"
                      >
                        {children}
                      </button>
                    );
                  }

                  // Handle relative links as wiki page navigation
                  if (
                    href &&
                    !href.startsWith("http") &&
                    !href.startsWith("#") &&
                    !href.startsWith("mailto:")
                  ) {
                    const pageName = href.replace(/\.md$/, "").replace(/^\.?\/?/, "");
                    return (
                      <button
                        onClick={() => handleWikiLink(pageName)}
                        className="text-primary hover:text-primary/80 underline underline-offset-2 transition-colors cursor-pointer"
                      >
                        {children}
                      </button>
                    );
                  }

                  return (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:text-primary/80 underline underline-offset-2 transition-colors"
                    >
                      {children}
                    </a>
                  );
                },
                img: ({ src, alt }) => {
                  let resolvedSrc = (typeof src === "string" ? src : "") || "";
                  if (resolvedSrc && !resolvedSrc.startsWith("http")) {
                    resolvedSrc = `https://raw.githubusercontent.com/wiki/${owner}/${name}/${resolvedSrc.replace(/^\.?\/?/, "")}`;
                  }
                  return (
                    <img
                      src={resolvedSrc}
                      alt={alt || ""}
                      className="max-w-full rounded-lg border border-border my-3"
                      loading="lazy"
                    />
                  );
                },
                code: ({ className, children, ...props }) => {
                  const isInline = !className;
                  if (isInline) {
                    return (
                      <code className="px-1.5 py-0.5 bg-background border border-border rounded text-xs font-mono text-primary">
                        {children}
                      </code>
                    );
                  }
                  return (
                    <code className={`${className || ""} text-xs`} {...props}>
                      {children}
                    </code>
                  );
                },
                pre: ({ children }) => (
                  <pre className="bg-background border border-border rounded-lg p-4 mb-4 overflow-x-auto text-sm font-mono text-foreground/90">
                    {children}
                  </pre>
                ),
                blockquote: ({ children }) => (
                  <blockquote className="border-l-3 border-primary/40 pl-4 my-4 text-muted-foreground italic">
                    {children}
                  </blockquote>
                ),
                ul: ({ children }) => (
                  <ul className="list-disc list-inside mb-4 text-sm text-foreground/85 space-y-1.5 ml-2">
                    {children}
                  </ul>
                ),
                ol: ({ children }) => (
                  <ol className="list-decimal list-inside mb-4 text-sm text-foreground/85 space-y-1.5 ml-2">
                    {children}
                  </ol>
                ),
                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                table: ({ children }) => (
                  <div className="overflow-x-auto mb-4">
                    <table className="w-full text-sm border-collapse">{children}</table>
                  </div>
                ),
                thead: ({ children }) => <thead className="bg-background">{children}</thead>,
                th: ({ children }) => (
                  <th className="border border-border px-3 py-2 text-left text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                    {children}
                  </th>
                ),
                td: ({ children }) => (
                  <td className="border border-border px-3 py-2 text-foreground/85">{children}</td>
                ),
                hr: () => (
                  <hr className="border-0 h-px bg-gradient-to-r from-transparent via-border to-transparent my-6" />
                ),
              }}
            >
              {processedContent}
            </ReactMarkdown>
          </div>
        ) : (
          <div className="text-muted-foreground text-sm">No content available.</div>
        )}
      </div>
    </div>
  );
}
