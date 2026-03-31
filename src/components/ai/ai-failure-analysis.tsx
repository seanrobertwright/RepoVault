"use client";
import { useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { useAIFailureAnalysis } from "@/hooks/use-ai";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface AIFailureAnalysisProps {
  logContent: string;
  workflowName: string;
}

export function AIFailureAnalysis({ logContent, workflowName }: AIFailureAnalysisProps) {
  const [result, setResult] = useState<string | null>(null);
  const analysis = useAIFailureAnalysis();

  const handleAnalyze = () => {
    // Send last 200 lines to avoid huge token costs
    const lines = logContent.split("\n");
    const truncated = lines.slice(-200).join("\n");
    analysis.mutate(
      { logContent: truncated, workflowName },
      { onSuccess: (data) => setResult(data.content) }
    );
  };

  return (
    <div>
      <button
        onClick={handleAnalyze}
        disabled={analysis.isPending}
        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm bg-red-600/20 border border-red-500/30 text-red-300 rounded-md hover:bg-red-600/30 disabled:opacity-50"
      >
        {analysis.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {analysis.isPending ? "Analyzing..." : "Analyze Failure"}
      </button>

      {analysis.isError && (
        <p className="mt-2 text-sm text-red-400">{analysis.error.message}</p>
      )}

      {result && (
        <div className="mt-3 p-4 bg-gray-800/50 border border-gray-700 rounded-lg">
          <div className="flex items-center gap-2 text-xs text-purple-400 mb-2">
            <Sparkles className="w-3 h-3" /> AI Failure Analysis
          </div>
          <div className="prose prose-invert prose-sm max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{result}</ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
}
