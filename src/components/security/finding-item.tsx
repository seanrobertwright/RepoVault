"use client";

import { Lightbulb } from "lucide-react";
import type { Finding } from "@/lib/security/types";
import { Badge } from "@/components/ui/badge";

const severityColors: Record<Finding["severity"], string> = {
  critical: "bg-red-600 text-white border-red-600",
  high: "bg-orange-500 text-white border-orange-500",
  medium: "bg-yellow-500 text-black border-yellow-500",
  low: "bg-green-600 text-white border-green-600",
  info: "bg-blue-500 text-white border-blue-500",
};

function highlightLine(snippet: string, targetLine?: number): React.ReactNode {
  if (!snippet) return null;

  const lines = snippet.split("\n");
  // Try to determine starting line number from the snippet context
  // The snippet may include surrounding lines; the offending line is `targetLine`
  // We'll try to match based on a simple heuristic: if we have line numbers, great;
  // otherwise we highlight the middle line or the line matching targetLine offset.

  return (
    <div className="overflow-x-auto rounded-md bg-zinc-950 text-sm font-mono">
      {lines.map((line, idx) => {
        // Check if this line likely corresponds to the offending line
        // Simple approach: highlight the line that contains the targetLine number
        const lineNum = targetLine
          ? targetLine - Math.floor(lines.length / 2) + idx
          : idx + 1;
        const isOffending = targetLine ? lineNum === targetLine : false;

        return (
          <div
            key={idx}
            className={`flex ${isOffending ? "bg-red-900/40 border-l-2 border-red-500" : ""}`}
          >
            <span className="select-none w-12 text-right pr-3 text-zinc-500 shrink-0 py-0.5">
              {lineNum}
            </span>
            <span className="py-0.5 pr-4 text-zinc-200 whitespace-pre">
              {line}
            </span>
          </div>
        );
      })}
    </div>
  );
}

interface FindingItemProps {
  finding: Finding;
}

export function FindingItem({ finding }: FindingItemProps) {
  return (
    <div className="border rounded-lg p-4 space-y-3 bg-card">
      {/* Header: severity badge + message */}
      <div className="flex items-start gap-3">
        <Badge className={`${severityColors[finding.severity]} capitalize text-xs`}>
          {finding.severity}
        </Badge>
        <p className="text-sm text-foreground leading-relaxed">{finding.message}</p>
      </div>

      {/* File reference */}
      {finding.file && (
        <div className="text-xs font-mono text-muted-foreground hover:text-foreground transition-colors cursor-default">
          {finding.file}
          {finding.line != null && `:${finding.line}`}
        </div>
      )}

      {/* Code snippet */}
      {finding.codeSnippet && (
        <div className="mt-2">
          {highlightLine(finding.codeSnippet, finding.line)}
        </div>
      )}

      {/* Remediation */}
      {finding.remediation && (
        <div className="flex items-start gap-2 text-sm text-muted-foreground bg-muted/50 rounded-md p-3">
          <Lightbulb className="h-4 w-4 text-yellow-500 mt-0.5 shrink-0" />
          <span>{finding.remediation}</span>
        </div>
      )}
    </div>
  );
}
