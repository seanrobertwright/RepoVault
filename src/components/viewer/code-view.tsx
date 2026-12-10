"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";

interface CodeViewProps { html: string; lineCount: number; }

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

const currentHash = () => window.location.hash;

/** The lines a hash such as `#L3` or `#L3-L7` points at, or null for any other. */
function parseHash(hash: string): { start: number; end: number } | null {
  const match = hash.match(/^#L(\d+)(?:-L(\d+))?$/);
  if (!match) return null;
  const start = parseInt(match[1], 10);
  return { start, end: match[2] ? parseInt(match[2], 10) : start };
}

export function CodeView({ html, lineCount }: CodeViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const highlightedLines = parseHash(
    useSyncExternalStore(subscribeToHash, currentHash, () => ""),
  );

  // Scroll to the linked line once the file is shown.
  useEffect(() => {
    const range = parseHash(currentHash());
    if (!range) return;
    const timer = setTimeout(() => {
      const el = containerRef.current?.querySelector(`[data-line-num="${range.start}"]`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 100);
    return () => clearTimeout(timer);
  }, [html]);

  function handleLineClick(lineNum: number, e: React.MouseEvent) {
    e.preventDefault();
    window.history.replaceState(null, "", `#L${lineNum}`);
    // replaceState does not announce the new hash.
    window.dispatchEvent(new HashChangeEvent("hashchange"));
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
