import { createHighlighter, type Highlighter } from "shiki";

let highlighterPromise: Promise<Highlighter> | null = null;

export async function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: ["vitesse-dark"],
      langs: [
        "javascript",
        "typescript",
        "tsx",
        "jsx",
        "json",
        "html",
        "css",
        "scss",
        "markdown",
        "yaml",
        "toml",
        "bash",
        "shell",
        "python",
        "rust",
        "go",
        "java",
        "c",
        "cpp",
        "csharp",
        "ruby",
        "php",
        "swift",
        "kotlin",
        "sql",
        "graphql",
        "xml",
        "dockerfile",
        "makefile",
        "plaintext",
      ],
    });
  }
  return highlighterPromise;
}

const extensionMap: Record<string, string> = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "tsx",
  jsx: "jsx",
  json: "json",
  html: "html",
  htm: "html",
  css: "css",
  scss: "scss",
  md: "markdown",
  mdx: "markdown",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  py: "python",
  rs: "rust",
  go: "go",
  java: "java",
  c: "c",
  h: "c",
  cpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  cs: "csharp",
  rb: "ruby",
  php: "php",
  swift: "swift",
  kt: "kotlin",
  kts: "kotlin",
  sql: "sql",
  graphql: "graphql",
  gql: "graphql",
  xml: "xml",
  svg: "xml",
  dockerfile: "dockerfile",
  makefile: "makefile",
  txt: "plaintext",
};

const filenameMap: Record<string, string> = {
  Dockerfile: "dockerfile",
  Makefile: "makefile",
  Jenkinsfile: "groovy",
  ".gitignore": "bash",
  ".env": "bash",
  ".env.local": "bash",
  ".env.example": "bash",
  ".bashrc": "bash",
  ".zshrc": "bash",
};

export function getLanguageFromPath(path: string): string {
  const filename = path.split("/").pop() || "";

  // Check exact filename matches first
  if (filenameMap[filename]) {
    return filenameMap[filename];
  }

  // Check extension
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  return extensionMap[ext] || "plaintext";
}
