import { readdir, readFile, stat } from "fs/promises";
import { join, relative } from "path";
import type { Finding } from "../types";

export function createFinding(
  testId: string,
  testName: string,
  severity: Finding["severity"],
  message: string,
  opts?: { file?: string; line?: number; codeSnippet?: string; remediation?: string }
): Finding {
  return {
    testId,
    testName,
    severity,
    message,
    ...opts,
  };
}

export function matchPattern(content: string, pattern: RegExp): RegExpExecArray[] {
  const matches: RegExpExecArray[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    matches.push(match);
  }
  return matches;
}

export function getLineNumber(content: string, index: number): number {
  return content.substring(0, index).split("\n").length;
}

export function getCodeSnippet(content: string, lineNum: number, context: number = 1): string {
  const lines = content.split("\n");
  const start = Math.max(0, lineNum - 1 - context);
  const end = Math.min(lines.length, lineNum + context);
  return lines
    .slice(start, end)
    .map((line, i) => `${start + i + 1} │ ${line}`)
    .join("\n");
}

export async function walkFiles(
  dir: string,
  opts?: { maxDepth?: number; ignore?: RegExp[] }
): Promise<string[]> {
  const maxDepth = opts?.maxDepth ?? 10;
  const ignore = opts?.ignore ?? [/node_modules/, /\.git/, /vendor/, /dist/, /build/];
  const files: string[] = [];

  async function walk(currentDir: string, depth: number) {
    if (depth > maxDepth) return;
    const entries = await readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);
      const relPath = relative(dir, fullPath);
      if (ignore.some((re) => re.test(relPath))) continue;
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        files.push(fullPath);
      }
    }
  }

  await walk(dir, 0);
  return files;
}

export async function readTextFile(filePath: string): Promise<string | null> {
  try {
    const info = await stat(filePath);
    if (info.size > 1_000_000) return null; // Skip files > 1MB
    return await readFile(filePath, "utf-8");
  } catch {
    return null;
  }
}

export type Scanner = (repoDir: string) => Promise<Finding[]>;
