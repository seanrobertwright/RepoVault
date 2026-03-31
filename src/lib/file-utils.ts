import {
  File,
  FileText,
  FileCode,
  FileJson,
  FileImage,
} from "lucide-react";
import { languageColors } from "@/lib/language-colors";

// Image extensions that browsers can render natively
export const IMAGE_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "svg", "webp", "ico", "bmp", "avif",
]);

// Map language names to file extensions for color lookup
const extToLanguage: Record<string, string> = {
  ts: "TypeScript", tsx: "TypeScript",
  js: "JavaScript", jsx: "JavaScript",
  py: "Python", rs: "Rust", go: "Go", java: "Java", rb: "Ruby",
  css: "CSS", html: "HTML", sh: "Shell", bash: "Shell",
};

function extColor(ext: string): string {
  const lang = extToLanguage[ext];
  return lang ? (languageColors[lang] ?? "var(--muted-foreground)") : "var(--muted-foreground)";
}

// File extension to icon/color mapping
const fileIconMap: Record<string, { icon: typeof File; color: string }> = {
  ts: { icon: FileCode, color: extColor("ts") },
  tsx: { icon: FileCode, color: extColor("tsx") },
  js: { icon: FileCode, color: extColor("js") },
  jsx: { icon: FileCode, color: extColor("jsx") },
  py: { icon: FileCode, color: extColor("py") },
  rs: { icon: FileCode, color: extColor("rs") },
  go: { icon: FileCode, color: extColor("go") },
  java: { icon: FileCode, color: extColor("java") },
  rb: { icon: FileCode, color: extColor("rb") },
  json: { icon: FileJson, color: "var(--muted-foreground)" },
  md: { icon: FileText, color: "var(--primary)" },
  mdx: { icon: FileText, color: "var(--primary)" },
  txt: { icon: FileText, color: "var(--muted-foreground)" },
  yml: { icon: FileCode, color: "#cb171e" },
  yaml: { icon: FileCode, color: "#cb171e" },
  toml: { icon: FileCode, color: "#9c4221" },
  css: { icon: FileCode, color: extColor("css") },
  scss: { icon: FileCode, color: "#c6538c" },
  html: { icon: FileCode, color: extColor("html") },
  svg: { icon: FileImage, color: "#ff9900" },
  png: { icon: FileImage, color: "var(--muted-foreground)" },
  jpg: { icon: FileImage, color: "var(--muted-foreground)" },
  jpeg: { icon: FileImage, color: "var(--muted-foreground)" },
  gif: { icon: FileImage, color: "var(--muted-foreground)" },
  webp: { icon: FileImage, color: "var(--muted-foreground)" },
  sh: { icon: FileCode, color: extColor("sh") },
  bash: { icon: FileCode, color: extColor("bash") },
  dockerfile: { icon: FileCode, color: "#384d54" },
  lock: { icon: File, color: "var(--muted-foreground)" },
};

export function getFileIcon(filename: string): { icon: typeof File; color: string } {
  const lower = filename.toLowerCase();
  if (lower === "dockerfile") return fileIconMap.dockerfile;

  const ext = lower.split(".").pop() || "";
  return fileIconMap[ext] || { icon: File, color: "var(--muted-foreground)" };
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isImageFile(path: string): boolean {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_EXTENSIONS.has(ext);
}

export function isBinaryContent(content: string | null): boolean {
  return content === null;
}
