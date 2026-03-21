// Client-side only — uses dynamic import to avoid SSR issues with WASM
import type { Parser as TreeSitterParser, Language } from "web-tree-sitter";

let initialized = false;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let ParserClass: any = null;
const grammars = new Map<string, Language>();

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

async function initParser(): Promise<void> {
  if (initialized) return;
  const mod = await import("web-tree-sitter");
  ParserClass = mod.Parser;
  await ParserClass.init();
  initialized = true;
}

export async function getParser(language: string): Promise<TreeSitterParser | null> {
  const grammarName = LANGUAGE_MAP[language];
  if (!grammarName) return null;

  try {
    await initParser();

    if (!grammars.has(language)) {
      const wasmPath = `/tree-sitter-grammars/${grammarName}.wasm`;
      const lang = await ParserClass.Language.load(wasmPath);
      grammars.set(language, lang);
    }

    const parser: TreeSitterParser = new ParserClass();
    parser.setLanguage(grammars.get(language)!);
    return parser;
  } catch {
    return null;
  }
}
