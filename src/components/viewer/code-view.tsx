"use client";
import { useEffect, useRef, useState, useCallback } from "react";

interface CodeViewProps { html: string; lineCount: number; }

export function CodeView({ html, lineCount }: CodeViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [highlightedLines, setHighlightedLines] = useState<{ start: number; end: number } | null>(null);

  const parseHash = useCallback(() => {
    const hash = window.location.hash;
    if (!hash) return null;
    const match = hash.match(/^#L(\d+)(?:-L(\d+))?$/);
    if (!match) return null;
    const start = parseInt(match[1], 10);
    const end = match[2] ? parseInt(match[2], 10) : start;
    return { start, end };
  }, []);

  useEffect(() => {
    const range = parseHash();
    if (range) {
      setHighlightedLines(range);
      // Scroll to highlighted line
      setTimeout(() => {
        const el = containerRef.current?.querySelector(`[data-line-num="${range.start}"]`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 100);
    }

    const onHashChange = () => {
      const r = parseHash();
      setHighlightedLines(r);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [html, parseHash]);

  function handleLineClick(lineNum: number, e: React.MouseEvent) {
    e.preventDefault();
    const hash = `#L${lineNum}`;
    window.history.replaceState(null, "", hash);
    setHighlightedLines({ start: lineNum, end: lineNum });
  }

  // Extract lines from shiki HTML
  // Shiki wraps each line in a <span class="line">...</span>
  const codeLines = html
    .replace(/<pre[^>]*><code[^>]*>/, "")
    .replace(/<\/code><\/pre>/, "")
    .split(/<span class="line">/);

  // First element is empty or contains opening tags
  const lines: string[] = [];
  for (let i = 0; i < codeLines.length; i++) {
    const line = codeLines[i];
    if (i === 0 && !line.trim()) continue;
    // Remove trailing </span> that closes the line span
    lines.push(line.replace(/<\/span>$/, ""));
  }

  // Use lineCount if we couldn't parse lines properly
  const totalLines = lines.length > 0 ? lines.length : lineCount;

  return (
    <div ref={containerRef}
      className="overflow-auto max-h-[calc(100vh-200px)] border border-t-0 border-border rounded-b-lg bg-background">
      <table className="w-full border-collapse font-mono text-sm leading-6" style={{ minWidth: "100%" }}>
        <tbody>
          {lines.length > 0 ? (
            lines.map((lineHtml, i) => {
              const num = i + 1;
              const isHighlighted = highlightedLines &&
                num >= highlightedLines.start && num <= highlightedLines.end;
              return (
                <tr
                  key={num}
                  data-line-num={num}
                  className={`hover:bg-secondary ${isHighlighted ? "bg-accent" : ""}`}
                >
                  <td
                    className="select-none text-right pr-4 pl-4 text-muted-foreground w-[1%] whitespace-nowrap cursor-pointer hover:text-primary align-top"
                    onClick={(e) => handleLineClick(num, e)}
                  >
                    {num}
                  </td>
                  <td
                    className="pl-4 pr-4 whitespace-pre"
                    dangerouslySetInnerHTML={{ __html: lineHtml }}
                  />
                </tr>
              );
            })
          ) : (
            // Fallback: render the raw HTML if line parsing failed
            Array.from({ length: totalLines }, (_, i) => (
              <tr key={i + 1} data-line-num={i + 1} className="hover:bg-secondary">
                <td
                  className="select-none text-right pr-4 pl-4 text-muted-foreground w-[1%] whitespace-nowrap cursor-pointer hover:text-primary"
                  onClick={(e) => handleLineClick(i + 1, e)}
                >
                  {i + 1}
                </td>
                <td className="pl-4 pr-4">
                  {i === 0 && (
                    <div dangerouslySetInnerHTML={{ __html: html }} />
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
