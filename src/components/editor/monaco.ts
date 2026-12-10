// The Monaco editor from our own bundle. By default @monaco-editor/react loads it from a
// CDN. Import this file only when an editor opens, because Monaco is large and needs a browser.
import * as monaco from "monaco-editor";
import { loader } from "@monaco-editor/react";

// Vite and Next.js bundle a worker when they see a literal `new Worker(new URL(...))`.
function startWorker(label: string): Worker {
  switch (label) {
    case "typescript":
    case "javascript":
      return new Worker(
        new URL("monaco-editor/esm/vs/language/typescript/ts.worker.js", import.meta.url),
        { type: "module" },
      );
    case "json":
      return new Worker(
        new URL("monaco-editor/esm/vs/language/json/json.worker.js", import.meta.url),
        { type: "module" },
      );
    case "css":
    case "scss":
    case "less":
      return new Worker(
        new URL("monaco-editor/esm/vs/language/css/css.worker.js", import.meta.url),
        { type: "module" },
      );
    case "html":
    case "handlebars":
    case "razor":
      return new Worker(
        new URL("monaco-editor/esm/vs/language/html/html.worker.js", import.meta.url),
        { type: "module" },
      );
    default:
      return new Worker(
        new URL("monaco-editor/esm/vs/editor/editor.worker.js", import.meta.url),
        { type: "module" },
      );
  }
}

window.MonacoEnvironment = { getWorker: (_moduleId, label) => startWorker(label) };
loader.config({ monaco });

export { DiffEditor, Editor } from "@monaco-editor/react";
