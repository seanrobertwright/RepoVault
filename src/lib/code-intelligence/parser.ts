import type TreeSitter from "web-tree-sitter";

let Parser: typeof TreeSitter | null = null;
const grammars = new Map<string, TreeSitter.Language>();

const LANGUAGE_MAP: Record<string, string> = {
  typescript: "tree-sitter-typescript",
  javascript: "tree-sitter-javascript",
  tsx: "tree-sitter-tsx",
  python: "tree-sitter-python",
  go: "tree-sitter-go",
  rust: "tree-sitter-rust",
  java: "tree-sitter-java",
  c: "tree-sitter-c",
  cpp: "tree-sitter-cpp",
};

export function getLanguageForFile(filename: string): string | null {
  const ext = filename.split(".").pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: "typescript", tsx: "tsx", js: "javascript", jsx: "javascript",
    py: "python", go: "go", rs: "rust", java: "java",
    c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp",
  };
  return map[ext || ""] || null;
}

export async function initParser(): Promise<typeof TreeSitter> {
  if (Parser) return Parser;
  const TreeSitterModule = await import("web-tree-sitter");
  await TreeSitterModule.default.init();
  Parser = TreeSitterModule.default;
  return Parser;
}

export async function getParser(language: string): Promise<TreeSitter | null> {
  const grammarName = LANGUAGE_MAP[language];
  if (!grammarName) return null;

  try {
    const TS = await initParser();

    if (!grammars.has(language)) {
      const wasmPath = `/tree-sitter-grammars/${grammarName}.wasm`;
      const lang = await TS.Language.load(wasmPath);
      grammars.set(language, lang);
    }

    const parser = new TS();
    parser.setLanguage(grammars.get(language)!);
    return parser;
  } catch {
    return null;
  }
}
