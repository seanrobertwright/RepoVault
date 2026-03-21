"use client";
import { useState } from "react";
import { Sparkles, Loader2, AlertTriangle, Info, XCircle } from "lucide-react";
import { useAIReview } from "@/hooks/use-ai";

interface Annotation {
  line: number;
  severity: "info" | "warning" | "error";
  category: string;
  message: string;
}

interface AIReviewPanelProps {
  filename: string;
  diff: string;
}

const SEVERITY_CONFIG = {
  info: { icon: Info, color: "text-blue-400", bg: "bg-blue-900/20 border-blue-800" },
  warning: { icon: AlertTriangle, color: "text-yellow-400", bg: "bg-yellow-900/20 border-yellow-800" },
  error: { icon: XCircle, color: "text-red-400", bg: "bg-red-900/20 border-red-800" },
};

export function AIReviewPanel({ filename, diff }: AIReviewPanelProps) {
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [showPanel, setShowPanel] = useState(false);
  const review = useAIReview();

  const handleReview = () => {
    review.mutate(
      { diff, filename },
      {
        onSuccess: (data) => {
          setAnnotations(data.annotations || []);
          setShowPanel(true);
        },
      }
    );
  };

  return (
    <div>
      <button
        onClick={handleReview}
        disabled={review.isPending}
        className="inline-flex items-center gap-1.5 px-2 py-1 text-xs bg-purple-600/20 border border-purple-500/30 text-purple-300 rounded hover:bg-purple-600/30 disabled:opacity-50"
      >
        {review.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
        {review.isPending ? "Reviewing..." : "AI Review"}
      </button>

      {review.isError && (
        <p className="mt-1 text-xs text-red-400">{review.error.message}</p>
      )}

      {showPanel && annotations.length > 0 && (
        <div className="mt-2 space-y-2">
          {annotations.map((a, i) => {
            const config = SEVERITY_CONFIG[a.severity] || SEVERITY_CONFIG.info;
            const Icon = config.icon;
            return (
              <div key={i} className={`flex items-start gap-2 p-2 text-sm border rounded ${config.bg}`}>
                <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${config.color}`} />
                <div>
                  <span className="text-xs text-gray-500">Line {a.line} · {a.category}</span>
                  <p className="text-gray-300">{a.message}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showPanel && annotations.length === 0 && (
        <p className="mt-2 text-sm text-green-400">No issues found</p>
      )}
    </div>
  );
}
