"use client";
import { useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { useAISummary } from "@/hooks/use-ai";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface AISummaryButtonProps {
  feature: string;
  content: string;
  systemPrompt: string;
  label?: string;
}

export function AISummaryButton({ feature, content, systemPrompt, label = "Generate Summary" }: AISummaryButtonProps) {
  const [result, setResult] = useState<string | null>(null);
  const summary = useAISummary();

  const handleClick = () => {
    summary.mutate(
      { feature, content, systemPrompt },
      { onSuccess: (data) => setResult(data.content) }
    );
  };

  return (
    <div>
      <button
        onClick={handleClick}
        disabled={summary.isPending}
        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm bg-purple-600/20 border border-purple-500/30 text-purple-300 rounded-md hover:bg-purple-600/30 disabled:opacity-50"
      >
        {summary.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {summary.isPending ? "Generating..." : label}
      </button>

      {summary.isError && (
        <p className="mt-2 text-sm text-red-400">{summary.error.message}</p>
      )}

      {result && (
        <div className="mt-3 p-4 bg-gray-800/50 border border-gray-700 rounded-lg">
          <div className="flex items-center gap-2 text-xs text-purple-400 mb-2">
            <Sparkles className="w-3 h-3" /> AI Generated
          </div>
          <div className="prose prose-invert prose-sm max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{result}</ReactMarkdown>
          </div>
        </div>
      )}
    </div>
  );
}
