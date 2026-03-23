import { createHighlighter, type Highlighter } from "shiki";

const globalForShiki = globalThis as unknown as {
  shikiHighlighter: Promise<Highlighter> | undefined;
};

export const SHIKI_THEME = "synthwave-84";
export const SHIKI_COLOR_REPLACEMENTS = { "#262335": "#16162a" };

export function getHighlighter(): Promise<Highlighter> {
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

if (process.env.NODE_ENV !== "production") {
  globalForShiki.shikiHighlighter = getHighlighter();
}
