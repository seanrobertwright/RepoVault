"use client";
import { useState } from "react";
import { Sparkles, Loader2, Tag } from "lucide-react";
import { useAITriage } from "@/hooks/use-ai";

interface TriageResult {
  labels: string[];
  priority: string;
  duplicates: number[];
  reasoning: string;
}

interface AITriagePanelProps {
  title: string;
  body: string;
  existingLabels: string[];
}

const PRIORITY_COLORS: Record<string, string> = {
  low: "text-gray-400",
  medium: "text-yellow-400",
  high: "text-orange-400",
  critical: "text-red-400",
};

export function AITriagePanel({ title, body, existingLabels }: AITriagePanelProps) {
  const [result, setResult] = useState<TriageResult | null>(null);
  const triage = useAITriage();

  const handleTriage = () => {
    triage.mutate(
      { title, body, existingLabels },
      {
        onSuccess: (data) => {
          if (data.triage) setResult(data.triage);
        },
      }
    );
  };

  return (
    <div>
      <button
        onClick={handleTriage}
        disabled={triage.isPending}
        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm bg-purple-600/20 border border-purple-500/30 text-purple-300 rounded-md hover:bg-purple-600/30 disabled:opacity-50"
      >
        {triage.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {triage.isPending ? "Analyzing..." : "AI Triage"}
      </button>

      {triage.isError && (
        <p className="mt-2 text-sm text-red-400">{triage.error.message}</p>
      )}

      {result && (
        <div className="mt-3 p-4 bg-gray-800/50 border border-gray-700 rounded-lg space-y-3">
          <div className="flex items-center gap-2 text-xs text-purple-400">
            <Sparkles className="w-3 h-3" /> AI Triage Suggestion
          </div>

          {/* Priority */}
          <div>
            <span className="text-xs text-gray-500">Priority: </span>
            <span className={`text-sm font-medium ${PRIORITY_COLORS[result.priority] || "text-gray-300"}`}>
              {result.priority}
            </span>
          </div>

          {/* Labels */}
          {result.labels.length > 0 && (
            <div>
              <span className="text-xs text-gray-500">Suggested labels: </span>
              <div className="flex flex-wrap gap-1 mt-1">
                {result.labels.map((label) => (
                  <span key={label} className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-gray-700 text-gray-300 rounded-full">
                    <Tag className="w-3 h-3" /> {label}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Duplicates */}
          {result.duplicates.length > 0 && (
            <div>
              <span className="text-xs text-gray-500">Potential duplicates: </span>
              {result.duplicates.map((n) => (
                <span key={n} className="text-sm text-blue-400 mr-2">#{n}</span>
              ))}
            </div>
          )}

          {/* Reasoning */}
          <p className="text-sm text-gray-400">{result.reasoning}</p>
        </div>
      )}
    </div>
  );
}
