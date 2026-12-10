import { createHighlighter, type Highlighter } from "shiki";

const globalForShiki = globalThis as unknown as {
  shikiHighlighter: Promise<Highlighter> | undefined;
};

const SHIKI_THEME = "synthwave-84";
const SHIKI_COLOR_REPLACEMENTS = { "#262335": "#16162a" };

function getHighlighter(): Promise<Highlighter> {
  if (!globalForShiki.shikiHighlighter) {
    globalForShiki.shikiHighlighter = createHighlighter({
      themes: [SHIKI_THEME],
      langs: [
        "typescript", "javascript", "tsx", "jsx", "json", "html", "css",
        "python", "rust", "go", "java", "c", "cpp", "csharp", "ruby",
        "php", "swift", "kotlin", "scala", "shell", "bash", "sql",
        "yaml", "toml", "markdown", "dockerfile", "graphql", "xml",
        "plaintext",
      ],
    });
  }
  return globalForShiki.shikiHighlighter;
}

export function getLanguageFromPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    ts: "typescript", tsx: "tsx", js: "javascript", jsx: "jsx",
    json: "json", html: "html", css: "css", py: "python",
    rs: "rust", go: "go", java: "java", c: "c", cpp: "cpp",
    cs: "csharp", rb: "ruby", php: "php", swift: "swift",
    kt: "kotlin", scala: "scala", sh: "shell", bash: "bash",
    sql: "sql", yml: "yaml", yaml: "yaml", toml: "toml",
    md: "markdown", dockerfile: "dockerfile", graphql: "graphql",
    xml: "xml", svg: "xml",
  };
  return map[ext] || "plaintext";
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The code as HTML, colored for its language. Plain text when that cannot be done. */
export async function highlightCode(code: string, language: string): Promise<string> {
  for (const lang of [language, "plaintext"]) {
    try {
      const highlighter = await getHighlighter();
      return highlighter.codeToHtml(code, {
        lang,
        theme: SHIKI_THEME,
        colorReplacements: SHIKI_COLOR_REPLACEMENTS,
      });
    } catch {
      // Try again as plain text, then without the highlighter.
    }
  }
  return `<pre><code>${escapeHtml(code)}</code></pre>`;
}

if (process.env.NODE_ENV !== "production") {
  globalForShiki.shikiHighlighter = getHighlighter();
}
