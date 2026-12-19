"use client";

import { memo, useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { FileText } from "lucide-react";
import { skeletonWidth } from "@/lib/skeleton-width";
import { errorMessage } from "@/lib/errors";
import { Maths } from "@/components/markdown/maths";
import { MermaidDiagram } from "@/components/markdown/mermaid-diagram";
import { remarkMaths } from "@/components/markdown/remark-maths";
import type { ErrorBody, Readme } from "@/generated/api-types";

// Custom sanitization schema based on GitHub's — allows safe HTML while blocking XSS vectors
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
    input: ["type", "checked", "disabled", "readOnly"],
    td: ["align", "valign", "colSpan", "rowSpan"],
    th: ["align", "valign", "colSpan", "rowSpan"],
  },
};

interface ReadmeViewerProps {
  repoId: string;
  owner: string;
  name: string;
}

// Without `memo`, each render of the parent would draw every formula and diagram again.
export const ReadmeViewer = memo(function ReadmeViewer({ repoId, owner, name }: ReadmeViewerProps) {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function fetchReadme() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/readme`);
        if (!res.ok) {
          const data: ErrorBody = await res.json();
          throw new Error(data.error || `Error ${res.status}`);
        }
        const data: Readme = await res.json();
        if (!cancelled) setContent(data.content ?? null);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, "Failed to load README"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchReadme();
    return () => {
      cancelled = true;
    };
  }, [repoId]);

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-2 mb-6">
          <div className="w-5 h-5 bg-card rounded animate-pulse" />
          <div className="h-5 w-32 bg-card rounded animate-pulse" />
        </div>
        {[...Array(12)].map((_, i) => (
          <div
            key={i}
            className="h-4 bg-card rounded animate-pulse mb-3"
            style={{ width: `${skeletonWidth(i, 40, 95)}%`, animationDelay: `${i * 0.05}s` }}
          />
        ))}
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

  if (!content) {
    return (
      <div className="p-6 flex flex-col items-center justify-center py-20 text-center">
        <FileText className="w-10 h-10 text-muted-foreground/40 mb-3" />
        <p className="text-muted-foreground text-sm">No README found for this repository.</p>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="bg-card border border-destructive/20 rounded-xl overflow-hidden">
        {/* README header bar */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-destructive/15 bg-card">
          <FileText className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm font-medium text-foreground">README.md</span>
        </div>

        {/* Markdown content */}
        <div className="px-6 py-5 readme-content">
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMaths]}
            rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema]]}
            components={{
              h1: ({ children }) => (
                <h1 className="text-2xl font-bold text-foreground mb-4 mt-6 first:mt-0 pb-2 border-b border-destructive/15" style={{ textShadow: "var(--glow-muted)" }}>
                  {children}
                </h1>
              ),
              h2: ({ children }) => (
                <h2 className="text-xl font-bold text-foreground mb-3 mt-6 pb-2 border-b border-destructive/10" style={{ textShadow: "var(--glow-muted)" }}>
                  {children}
                </h2>
              ),
              h3: ({ children }) => (
                <h3 className="text-lg font-semibold text-foreground mb-2 mt-5">
                  {children}
                </h3>
              ),
              h4: ({ children }) => (
                <h4 className="text-base font-semibold text-foreground mb-2 mt-4">
                  {children}
                </h4>
              ),
              h5: ({ children }) => (
                <h5 className="text-sm font-semibold text-foreground mb-1 mt-3">
                  {children}
                </h5>
              ),
              h6: ({ children }) => (
                <h6 className="text-sm font-medium text-muted-foreground mb-1 mt-3">
                  {children}
                </h6>
              ),
              p: ({ children }) => (
                <p className="text-sm text-foreground/85 leading-relaxed mb-4">
                  {children}
                </p>
              ),
              a: ({ href, children }) => {
                // Convert relative links to GitHub URLs
                let resolvedHref = href || "#";
                if (resolvedHref && !resolvedHref.startsWith("http") && !resolvedHref.startsWith("#") && !resolvedHref.startsWith("mailto:")) {
                  resolvedHref = `https://github.com/${owner}/${name}/blob/HEAD/${resolvedHref.replace(/^\.?\//, "")}`;
                }
                return (
                  <a
                    href={resolvedHref}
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
                  resolvedSrc = `https://raw.githubusercontent.com/${owner}/${name}/HEAD/${resolvedSrc.replace(/^\.?\//, "")}`;
                }
                return (
                  <img
                    src={resolvedSrc}
                    alt={alt || ""}
                    className="max-w-full rounded-lg border border-destructive/15 my-3"
                    loading="lazy"
                  />
                );
              },
              code: ({ className, children, ...props }) => {
                if (className === "math-inline" || className === "math-display") {
                  return <Maths tex={String(children)} display={className === "math-display"} />;
                }
                const isInline = !className;
                if (isInline) {
                  return (
                    <code className="px-1.5 py-0.5 bg-background border border-destructive/15 rounded text-xs font-mono text-destructive">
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
              pre: ({ node, children }) => {
                // In a fenced block this is the `<code>`, whose class names the language.
                const block = node?.children[0];
                if (block?.type === "element") {
                  const language = String(block.properties.className);
                  const [text] = block.children;
                  const code = text?.type === "text" ? text.value.trim() : "";
                  if (language === "language-math") return <Maths tex={code} display />;
                  if (language === "language-mermaid") return <MermaidDiagram code={code} />;
                }
                return (
                  <pre className="bg-background border border-destructive/15 rounded-lg p-4 mb-4 overflow-x-auto text-sm font-mono text-foreground/90">
                    {children}
                  </pre>
                );
              },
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
              li: ({ children }) => (
                <li className="leading-relaxed">{children}</li>
              ),
              table: ({ children }) => (
                <div className="overflow-x-auto mb-4">
                  <table className="w-full text-sm border-collapse">
                    {children}
                  </table>
                </div>
              ),
              thead: ({ children }) => (
                <thead className="bg-background">{children}</thead>
              ),
              th: ({ children }) => (
                <th className="border border-destructive/15 px-3 py-2 text-left text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                  {children}
                </th>
              ),
              td: ({ children }) => (
                <td className="border border-destructive/15 px-3 py-2 text-foreground/85">
                  {children}
                </td>
              ),
              hr: () => (
                <hr className="border-0 h-px bg-gradient-to-r from-transparent via-destructive/30 to-transparent my-6" />
              ),
              input: ({ type, checked, ...props }) => {
                if (type === "checkbox") {
                  return (
                    <input
                      type="checkbox"
                      checked={checked}
                      readOnly
                      className="mr-2 accent-primary"
                      {...props}
                    />
                  );
                }
                return <input type={type} {...props} />;
              },
            }}
          >
            {content}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  );
});
