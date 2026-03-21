"use client";
import { CheckCircle, XCircle, Clock, Loader2, Ban, AlertTriangle } from "lucide-react";

const STATUS_CONFIG: Record<string, { icon: React.ReactNode; color: string; label: string }> = {
  completed: { icon: <CheckCircle className="w-4 h-4" />, color: "text-green-400", label: "Success" },
  success: { icon: <CheckCircle className="w-4 h-4" />, color: "text-green-400", label: "Success" },
  failure: { icon: <XCircle className="w-4 h-4" />, color: "text-red-400", label: "Failed" },
  cancelled: { icon: <Ban className="w-4 h-4" />, color: "text-gray-400", label: "Cancelled" },
  skipped: { icon: <Ban className="w-4 h-4" />, color: "text-gray-500", label: "Skipped" },
  in_progress: { icon: <Loader2 className="w-4 h-4 animate-spin" />, color: "text-yellow-400", label: "Running" },
  queued: { icon: <Clock className="w-4 h-4" />, color: "text-yellow-300", label: "Queued" },
  waiting: { icon: <Clock className="w-4 h-4" />, color: "text-yellow-300", label: "Waiting" },
  pending: { icon: <Clock className="w-4 h-4" />, color: "text-yellow-300", label: "Pending" },
  action_required: { icon: <AlertTriangle className="w-4 h-4" />, color: "text-orange-400", label: "Action Required" },
  timed_out: { icon: <XCircle className="w-4 h-4" />, color: "text-red-400", label: "Timed Out" },
  stale: { icon: <AlertTriangle className="w-4 h-4" />, color: "text-gray-400", label: "Stale" },
};

export function RunStatusBadge({ status, conclusion }: { status: string; conclusion?: string | null }) {
  const key = conclusion || status;
  const config = STATUS_CONFIG[key] || STATUS_CONFIG.pending;

  return (
    <span className={`inline-flex items-center gap-1.5 ${config.color}`}>
      {config.icon}
      <span className="text-sm">{config.label}</span>
    </span>
  );
}
