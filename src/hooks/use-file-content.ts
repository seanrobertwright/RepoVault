"use client";
import { useQuery } from "@tanstack/react-query";
import { getHighlighter, getLanguageFromPath, SHIKI_THEME, SHIKI_COLOR_REPLACEMENTS } from "@/lib/shiki";
import { isImageFile, isBinaryContent } from "@/lib/file-utils";

const MAX_DISPLAY_LINES = 2000;

export interface FileContentData {
  type: "text" | "image" | "binary";
  name: string;
  path: string;
  size: number;
  content: string | null;
  highlightedHtml: string | null;
  language: string;
  lineCount: number;
  truncated: boolean;
  totalLineCount: number;
  downloadUrl: string | null;
  htmlUrl: string | null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function useFileContent(owner: string, repo: string, path: string, ref?: string) {
  return useQuery<FileContentData>({
    queryKey: ["file-content", owner, repo, path, ref],
    queryFn: async (): Promise<FileContentData> => {
      const params = new URLSearchParams({ owner, repo, path });
      if (ref) params.set("ref", ref);
      const res = await fetch(`/api/github/blob?${params}`);
      if (!res.ok) throw new Error("Failed to fetch file");
      const data = await res.json();

      const name = data.name ?? path.split("/").pop() ?? "";
      const size = data.size ?? 0;
      const downloadUrl = data.downloadUrl ?? null;
      const htmlUrl = data.htmlUrl ?? null;

      // Image files: detect by extension, skip content processing
      if (isImageFile(path)) {
        return {
          type: "image",
          name, path, size,
          content: null,
          highlightedHtml: null,
          language: "image",
          lineCount: 0,
          truncated: false,
          totalLineCount: 0,
          downloadUrl,
          htmlUrl,
        };
      }

      // Binary files: GitHub API returns null content for binary files
      if (isBinaryContent(data.content)) {
        return {
          type: "binary",
          name, path, size,
          content: null,
          highlightedHtml: null,
          language: "binary",
          lineCount: 0,
          truncated: false,
          totalLineCount: 0,
          downloadUrl,
          htmlUrl,
        };
      }

      // Text files: truncate before highlighting
      const rawContent = data.content as string;
      const allLines = rawContent.split("\n");
      const totalLineCount = allLines.length;
      const truncated = totalLineCount > MAX_DISPLAY_LINES;
      const displayLines = truncated ? allLines.slice(0, MAX_DISPLAY_LINES) : allLines;
      const displayContent = displayLines.join("\n");
      const lineCount = displayLines.length;

      // Highlight with Shiki
      let highlightedHtml: string | null = null;
      const language = getLanguageFromPath(path);

      try {
        const highlighter = await getHighlighter();
        highlightedHtml = highlighter.codeToHtml(displayContent, {
          lang: language,
          theme: SHIKI_THEME,
          colorReplacements: SHIKI_COLOR_REPLACEMENTS,
        });
      } catch {
        // Retry with plaintext on language error
        try {
          const highlighter = await getHighlighter();
          highlightedHtml = highlighter.codeToHtml(displayContent, {
            lang: "plaintext",
            theme: SHIKI_THEME,
            colorReplacements: SHIKI_COLOR_REPLACEMENTS,
          });
        } catch {
          // Final fallback: escaped HTML
          highlightedHtml = `<pre><code>${escapeHtml(displayContent)}</code></pre>`;
        }
      }

      return {
        type: "text",
        name, path, size,
        content: displayContent,
        highlightedHtml,
        language,
        lineCount,
        truncated,
        totalLineCount,
        downloadUrl,
        htmlUrl,
      };
    },
    staleTime: 10 * 60 * 1000,
  });
}
