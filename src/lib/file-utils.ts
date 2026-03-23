import {
  File,
  FileText,
  FileCode,
  FileJson,
  FileImage,
} from "lucide-react";

// Image extensions that browsers can render natively
export const IMAGE_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "svg", "webp", "ico", "bmp", "avif",
]);

// File extension to icon/color mapping
const fileIconMap: Record<string, { icon: typeof File; color: string }> = {
  ts: { icon: FileCode, color: "#3178c6" },
  tsx: { icon: FileCode, color: "#3178c6" },
  js: { icon: FileCode, color: "#f1e05a" },
  jsx: { icon: FileCode, color: "#f1e05a" },
  py: { icon: FileCode, color: "#3572A5" },
  rs: { icon: FileCode, color: "#dea584" },
  go: { icon: FileCode, color: "#00ADD8" },
  java: { icon: FileCode, color: "#b07219" },
  rb: { icon: FileCode, color: "#701516" },
  json: { icon: FileJson, color: "var(--muted-foreground)" },
  md: { icon: FileText, color: "var(--primary)" },
  mdx: { icon: FileText, color: "var(--primary)" },
  txt: { icon: FileText, color: "var(--muted-foreground)" },
  yml: { icon: FileCode, color: "#cb171e" },
  yaml: { icon: FileCode, color: "#cb171e" },
  toml: { icon: FileCode, color: "#9c4221" },
  css: { icon: FileCode, color: "#563d7c" },
  scss: { icon: FileCode, color: "#c6538c" },
  html: { icon: FileCode, color: "#e34c26" },
  svg: { icon: FileImage, color: "#ff9900" },
  png: { icon: FileImage, color: "var(--muted-foreground)" },
  jpg: { icon: FileImage, color: "var(--muted-foreground)" },
  jpeg: { icon: FileImage, color: "var(--muted-foreground)" },
  gif: { icon: FileImage, color: "var(--muted-foreground)" },
  webp: { icon: FileImage, color: "var(--muted-foreground)" },
  sh: { icon: FileCode, color: "#89e051" },
  bash: { icon: FileCode, color: "#89e051" },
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
