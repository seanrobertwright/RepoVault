"use client";

import React, { useEffect, useRef, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";

// ---------------------------------------------------------------------------
// GitHub-style alert types
// ---------------------------------------------------------------------------
const ALERT_STYLES: Record<string, { color: string; label: string }> = {
  NOTE: { color: "var(--primary)", label: "Note" },
  TIP: { color: "var(--chart-5)", label: "Tip" },
  IMPORTANT: { color: "var(--ring)", label: "Important" },
  WARNING: { color: "var(--destructive)", label: "Warning" },
  CAUTION: { color: "var(--destructive)", label: "Caution" },
};

// ---------------------------------------------------------------------------
// Mermaid rendering component (dynamic import, single init)
// ---------------------------------------------------------------------------
let mermaidInitialized = false;

function MermaidBlock({ code }: { code: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            theme: "dark",
            themeVariables: {
              primaryColor: "var(--card)",
              primaryTextColor: "var(--foreground)",
              primaryBorderColor: "var(--primary)",
              lineColor: "var(--muted-foreground)",
            },
          });
          mermaidInitialized = true;
        }

        if (cancelled || !containerRef.current) return;

        const id = `mermaid-${Math.random().toString(36).slice(2, 10)}`;
        const { svg } = await mermaid.render(id, code);

        if (!cancelled && containerRef.current) {
          containerRef.current.innerHTML = svg;
        }
      } catch (err) {
        if (!cancelled && containerRef.current) {
          containerRef.current.textContent = `Mermaid error: ${err}`;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code]);

  return <div ref={containerRef} className="my-4 flex justify-center" />;
}

// ---------------------------------------------------------------------------
// KaTeX CSS loader (inject link tag once)
// ---------------------------------------------------------------------------
let katexCssLoaded = false;
function ensureKaTeXCss() {
  if (katexCssLoaded || typeof document === "undefined") return;
  katexCssLoaded = true;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css";
  document.head.appendChild(link);
}

// ---------------------------------------------------------------------------
// KaTeX rendering component (dynamic import)
// ---------------------------------------------------------------------------
function KaTeXInline({ math }: { math: string }) {
  const spanRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const katex = (await import("katex")).default;
        ensureKaTeXCss();

        if (!cancelled && spanRef.current) {
          katex.render(math, spanRef.current, {
            throwOnError: false,
            displayMode: false,
          });
        }
      } catch {
        if (!cancelled && spanRef.current) {
          spanRef.current.textContent = math;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [math]);

  return <span ref={spanRef} />;
}

function KaTeXBlock({ math }: { math: string }) {
  const divRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const katex = (await import("katex")).default;
        ensureKaTeXCss();

        if (!cancelled && divRef.current) {
          katex.render(math, divRef.current, {
            throwOnError: false,
            displayMode: true,
          });
        }
      } catch {
        if (!cancelled && divRef.current) {
          divRef.current.textContent = math;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [math]);

  return <div ref={divRef} className="my-4 text-center" />;
}

// ---------------------------------------------------------------------------
// Pre-process content: replace KaTeX delimiters with placeholder HTML tags
// so react-markdown can pass them through via rehypeRaw.
// ---------------------------------------------------------------------------
function preprocessContent(content: string): string {
  // Block math: $$...$$
  let processed = content.replace(
    /\$\$([\s\S]+?)\$\$/g,
    (_, math) =>
      `<div data-katex-block="${encodeURIComponent(math.trim())}"></div>`
  );

  // Inline math: $...$  (not preceded/followed by $)
  processed = processed.replace(
    /(?<!\$)\$(?!\$)(.+?)(?<!\$)\$(?!\$)/g,
    (_, math) =>
      `<span data-katex-inline="${encodeURIComponent(math.trim())}"></span>`
  );

  return processed;
}

// ---------------------------------------------------------------------------
// Parse GitHub alert blockquotes
// ---------------------------------------------------------------------------
function parseAlertType(children: React.ReactNode): {
  type: string;
  rest: React.ReactNode;
} | null {
  const childArray = React.Children.toArray(children);

  for (const child of childArray) {
    if (!React.isValidElement(child)) continue;
    const props = child.props as { children?: React.ReactNode };
    if (!props.children) continue;

    const grandChildren = React.Children.toArray(props.children);
    for (const gc of grandChildren) {
      if (typeof gc !== "string") continue;
      const match = gc.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/);
      if (match) {
        return { type: match[1], rest: children };
      }
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
interface EnhancedMarkdownProps {
  content: string;
  className?: string;
}

export function EnhancedMarkdown({ content, className }: EnhancedMarkdownProps) {
  const processed = useMemo(() => preprocessContent(content), [content]);

  const components: Components = useMemo(
    () => ({
      code: ({ className: codeClassName, children, ...rest }) => {
        const match = /language-(\w+)/.exec(codeClassName || "");
        const lang = match?.[1];
        const codeString = String(children).replace(/\n$/, "");

        if (lang === "mermaid") {
          return <MermaidBlock code={codeString} />;
        }

        // Inline code (no language class)
        if (!lang) {
          return (
            <code
              className="px-1.5 py-0.5 bg-accent rounded text-destructive"
              {...rest}
            >
              {children}
            </code>
          );
        }

        return (
          <code className={codeClassName} {...rest}>
            {children}
          </code>
        );
      },

      blockquote: ({ children, ...rest }) => {
        const alert = parseAlertType(children);

        if (alert) {
          const style = ALERT_STYLES[alert.type];
          return (
            <div
              className="my-4 rounded-lg border-l-4 p-4"
              style={{
                borderColor: style.color,
                backgroundColor: `${style.color}10`,
              }}
            >
              <p
                className="mb-1 text-sm font-bold"
                style={{ color: style.color }}
              >
                {style.label}
              </p>
              <div className="text-sm text-muted-foreground">{children}</div>
            </div>
          );
        }

        return <blockquote {...rest}>{children}</blockquote>;
      },

      div: ({ node, ...rest }) => {
        const props = rest as Record<string, unknown>;
        const katexBlock = props["data-katex-block"];
        if (typeof katexBlock === "string") {
          return <KaTeXBlock math={decodeURIComponent(katexBlock)} />;
        }
        return <div {...rest} />;
      },

      span: ({ node, ...rest }) => {
        const props = rest as Record<string, unknown>;
        const katexInline = props["data-katex-inline"];
        if (typeof katexInline === "string") {
          return <KaTeXInline math={decodeURIComponent(katexInline)} />;
        }
        return <span {...rest} />;
      },
    }),
    []
  );

  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeSanitize]}
        components={components}
      >
        {processed}
      </ReactMarkdown>
    </div>
  );
}
