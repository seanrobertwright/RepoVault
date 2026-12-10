"use client";
import { lazy, Suspense } from "react";
import type { DiffEditorProps, EditorProps } from "@monaco-editor/react";
import { Loader2 } from "lucide-react";

const LazyEditor = lazy(() => import("./monaco").then((mod) => ({ default: mod.Editor })));
const LazyDiffEditor = lazy(() => import("./monaco").then((mod) => ({ default: mod.DiffEditor })));

const loading = (
  <div className="flex items-center justify-center h-[400px] bg-background">
    <Loader2 className="w-5 h-5 text-primary animate-spin" />
  </div>
);

const MonacoEditor = (props: EditorProps) => (
  <Suspense fallback={loading}>
    <LazyEditor {...props} />
  </Suspense>
);

const MonacoDiffEditor = (props: DiffEditorProps) => (
  <Suspense fallback={loading}>
    <LazyDiffEditor {...props} />
  </Suspense>
);

const EXTENSION_TO_LANGUAGE: Record<string, string> = {
  ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript",
  json: "json", md: "markdown", mdx: "markdown", py: "python", rs: "rust",
  go: "go", java: "java", rb: "ruby", css: "css", scss: "scss", html: "html",
  xml: "xml", yml: "yaml", yaml: "yaml", toml: "ini", sh: "shell",
  bash: "shell", sql: "sql", graphql: "graphql", dockerfile: "dockerfile",
  c: "c", cpp: "cpp", h: "c", hpp: "cpp", cs: "csharp", swift: "swift",
  kt: "kotlin", php: "php", lua: "lua",
};

function getLanguageFromFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower === "dockerfile") return "dockerfile";
  if (lower === "makefile") return "makefile";
  const ext = lower.split(".").pop() || "";
  return EXTENSION_TO_LANGUAGE[ext] || "plaintext";
}

interface CodeEditorProps {
  value: string;
  fileName: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
}

export function CodeEditor({ value, fileName, onChange, readOnly = false }: CodeEditorProps) {
  const language = getLanguageFromFileName(fileName);

  return (
    <div className="border border-border rounded-b-lg overflow-hidden">
      <MonacoEditor
        height="500px"
        language={language}
        value={value}
        onChange={(val) => onChange?.(val || "")}
        theme="vs-dark"
        options={{
          readOnly,
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
          lineNumbers: "on",
          scrollBeyondLastLine: false,
          wordWrap: "on",
          padding: { top: 12 },
          renderLineHighlight: "line",
          cursorBlinking: "smooth",
          smoothScrolling: true,
          bracketPairColorization: { enabled: true },
        }}
        beforeMount={(monaco) => {
          monaco.editor.defineTheme("cyberpunk", {
            base: "vs-dark",
            inherit: true,
            rules: [
              { token: "keyword", foreground: "b44dff", fontStyle: "bold" },
              { token: "string", foreground: "39ff14" },
              { token: "number", foreground: "ff6e27" },
              { token: "comment", foreground: "8888aa", fontStyle: "italic" },
              { token: "type", foreground: "ff6e27" },
              { token: "function", foreground: "00f0ff" },
              { token: "variable", foreground: "e0e0ff" },
              { token: "operator", foreground: "8888aa" },
              { token: "delimiter", foreground: "8888aa" },
              { token: "tag", foreground: "ff2d95" },
              { token: "attribute.name", foreground: "b44dff" },
              { token: "attribute.value", foreground: "39ff14" },
            ],
            colors: {
              "editor.background": "#0a0a14",
              "editor.foreground": "#e0e0ff",
              "editor.lineHighlightBackground": "#16162a",
              "editor.selectionBackground": "#00f0ff30",
              "editor.inactiveSelectionBackground": "#00f0ff15",
              "editorLineNumber.foreground": "#555570",
              "editorLineNumber.activeForeground": "#00f0ff",
              "editorCursor.foreground": "#00f0ff",
              "editorWhitespace.foreground": "#2a2a3a",
              "editorIndentGuide.background": "#2a2a3a",
              "editorIndentGuide.activeBackground": "#555570",
              "editor.wordHighlightBackground": "#00f0ff15",
              "editorBracketMatch.background": "#00f0ff20",
              "editorBracketMatch.border": "#00f0ff50",
            },
          });
        }}
        onMount={(editor, monaco) => {
          monaco.editor.setTheme("cyberpunk");
        }}
      />
    </div>
  );
}

interface CodeDiffEditorProps {
  original: string;
  modified: string;
  fileName: string;
}

export function CodeDiffEditor({ original, modified, fileName }: CodeDiffEditorProps) {
  const language = getLanguageFromFileName(fileName);

  return (
    <div className="border border-border rounded-b-lg overflow-hidden">
      <MonacoDiffEditor
        height="500px"
        language={language}
        original={original}
        modified={modified}
        theme="vs-dark"
        options={{
          readOnly: true,
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
          scrollBeyondLastLine: false,
          renderSideBySide: true,
          padding: { top: 12 },
        }}
        beforeMount={(monaco) => {
          try {
            monaco.editor.defineTheme("cyberpunk", {
              base: "vs-dark",
              inherit: true,
              rules: [
                { token: "keyword", foreground: "b44dff", fontStyle: "bold" },
                { token: "string", foreground: "39ff14" },
                { token: "number", foreground: "ff6e27" },
                { token: "comment", foreground: "8888aa", fontStyle: "italic" },
                { token: "type", foreground: "ff6e27" },
                { token: "function", foreground: "00f0ff" },
                { token: "variable", foreground: "e0e0ff" },
                { token: "operator", foreground: "8888aa" },
                { token: "delimiter", foreground: "8888aa" },
                { token: "tag", foreground: "ff2d95" },
                { token: "attribute.name", foreground: "b44dff" },
                { token: "attribute.value", foreground: "39ff14" },
              ],
              colors: {
                "editor.background": "#0a0a14",
                "editor.foreground": "#e0e0ff",
                "editor.lineHighlightBackground": "#16162a",
                "editor.selectionBackground": "#00f0ff30",
                "editorLineNumber.foreground": "#555570",
                "editorLineNumber.activeForeground": "#00f0ff",
                "editorCursor.foreground": "#00f0ff",
                "editorWhitespace.foreground": "#2a2a3a",
              },
            });
          } catch {
            // Theme already defined
          }
        }}
        onMount={(_editor, monaco) => {
          monaco.editor.setTheme("cyberpunk");
        }}
      />
    </div>
  );
}
