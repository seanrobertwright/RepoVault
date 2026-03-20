"use client";
import { useEffect, useRef } from "react";

interface CodeViewProps { html: string; lineCount: number; }

export function CodeView({ html, lineCount }: CodeViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || !containerRef.current) return;
    const match = hash.match(/^#L(\d+)(?:-L(\d+))?$/);
    if (!match) return;
    const startLine = parseInt(match[1], 10);
    const endLine = match[2] ? parseInt(match[2], 10) : startLine;
    const lines = containerRef.current.querySelectorAll(".line");
    lines.forEach((line, i) => {
      const lineNum = i + 1;
      if (lineNum >= startLine && lineNum <= endLine) line.classList.add("bg-[#1a1a3a]");
    });
    const targetLine = lines[startLine - 1];
    if (targetLine) targetLine.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [html]);

  function handleClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    const lineNum = target.closest("[data-line]")?.getAttribute("data-line");
    if (lineNum) window.history.replaceState(null, "", `#L${lineNum}`);
  }

  return (
    <div ref={containerRef}
      className="overflow-auto border border-t-0 border-[#2a2a3a] rounded-b-lg bg-[#0d0d1a]"
      onClick={handleClick}>
      <div className="font-mono text-sm leading-6 p-4 [&_.line]:px-4 [&_.line]:min-h-[1.5rem] [&_.line]:hover:bg-[#12122a]"
        dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
