"use client";

import { useState, useEffect } from "react";
import { Loader2, FileText } from "lucide-react";

interface ReadmeViewerProps {
  repoId: string;
  owner: string;
  repoName: string;
}

/**
 * Simple markdown-to-HTML converter for README rendering.
 * Handles common markdown patterns without external dependencies.
 */
function renderMarkdown(md: string, owner: string, repo: string): string {
  let html = md;

  // Escape HTML (basic)
  html = html
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Code blocks (fenced)
  html = html.replace(
    /```(\w*)\n([\s\S]*?)```/g,
    (_match, _lang, code) =>
      `<pre class="readme-code-block"><code>${code.trim()}</code></pre>`
  );

  // Inline code
  html = html.replace(
    /`([^`]+)`/g,
    '<code class="readme-inline-code">$1</code>'
  );

  // Images: ![alt](url)
  html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, url) => {
    let resolvedUrl = url.trim();
    if (
      !resolvedUrl.startsWith("http://") &&
      !resolvedUrl.startsWith("https://")
    ) {
      resolvedUrl = `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${resolvedUrl.replace(/^\.?\//, "")}`;
    }
    return `<img src="${resolvedUrl}" alt="${alt}" class="readme-image" />`;
  });

  // Links: [text](url)
  html = html.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer" class="readme-link">$1</a>'
  );

  // Headers
  html = html.replace(
    /^######\s+(.+)$/gm,
    '<h6 class="readme-h6">$1</h6>'
  );
  html = html.replace(
    /^#####\s+(.+)$/gm,
    '<h5 class="readme-h5">$1</h5>'
  );
  html = html.replace(
    /^####\s+(.+)$/gm,
    '<h4 class="readme-h4">$1</h4>'
  );
  html = html.replace(
    /^###\s+(.+)$/gm,
    '<h3 class="readme-h3">$1</h3>'
  );
  html = html.replace(
    /^##\s+(.+)$/gm,
    '<h2 class="readme-h2">$1</h2>'
  );
  html = html.replace(
    /^#\s+(.+)$/gm,
    '<h1 class="readme-h1">$1</h1>'
  );

  // Bold
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  // Italic
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
  // Strikethrough
  html = html.replace(/~~(.+?)~~/g, "<del>$1</del>");

  // Horizontal rule
  html = html.replace(/^---+$/gm, '<hr class="readme-hr" />');

  // Blockquotes
  html = html.replace(
    /^&gt;\s+(.+)$/gm,
    '<blockquote class="readme-blockquote">$1</blockquote>'
  );

  // Unordered lists
  html = html.replace(
    /^[\-\*]\s+(.+)$/gm,
    '<li class="readme-li">$1</li>'
  );

  // Ordered lists
  html = html.replace(
    /^\d+\.\s+(.+)$/gm,
    '<li class="readme-li readme-oli">$1</li>'
  );

  // Wrap consecutive <li> elements in <ul>
  html = html.replace(
    /(<li class="readme-li">[\s\S]*?<\/li>\n?)+/g,
    '<ul class="readme-ul">$&</ul>'
  );

  // Paragraphs: wrap non-tagged lines
  html = html
    .split("\n\n")
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return "";
      if (
        trimmed.startsWith("<h") ||
        trimmed.startsWith("<pre") ||
        trimmed.startsWith("<ul") ||
        trimmed.startsWith("<ol") ||
        trimmed.startsWith("<blockquote") ||
        trimmed.startsWith("<hr") ||
        trimmed.startsWith("<img")
      ) {
        return trimmed;
      }
      return `<p class="readme-p">${trimmed.replace(/\n/g, "<br/>")}</p>`;
    })
    .join("\n");

  return html;
}

export function ReadmeViewer({ repoId, owner, repoName }: ReadmeViewerProps) {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchReadme() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/repos/${repoId}/readme`);
        if (!res.ok) throw new Error("Failed to fetch README");
        const data = await res.json();
        setContent(data.content || null);
      } catch {
        setError("Failed to load README");
      } finally {
        setLoading(false);
      }
    }
    fetchReadme();
  }, [repoId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-5 h-5 text-[#00f0ff] animate-spin" />
        <span className="ml-2 text-sm text-[#8888aa]">Loading README...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-16">
        <p className="text-sm text-[#ff2d95]">{error}</p>
      </div>
    );
  }

  if (!content) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3">
        <FileText className="w-8 h-8 text-[#8888aa]" />
        <p className="text-sm text-[#8888aa]">No README found</p>
      </div>
    );
  }

  const renderedHtml = renderMarkdown(content, owner, repoName);

  return (
    <div className="p-5 overflow-auto">
      <div
        className="readme-content"
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    </div>
  );
}
