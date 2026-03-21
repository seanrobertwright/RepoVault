"use client";
import { useState } from "react";
import { useSubmitReview } from "@/hooks/use-pr";
import { CheckCircle2, XCircle, MessageSquare, Loader2, Send } from "lucide-react";

interface PRReviewPanelProps {
  owner: string;
  repo: string;
  number: number;
  pendingComments?: number;
}

export function PRReviewPanel({
  owner,
  repo,
  number,
  pendingComments = 0,
}: PRReviewPanelProps) {
  const [event, setEvent] = useState<
    "APPROVE" | "REQUEST_CHANGES" | "COMMENT"
  >("COMMENT");
  const [body, setBody] = useState("");
  const [open, setOpen] = useState(false);
  const submitReview = useSubmitReview(owner, repo, number);

  const handleSubmit = async () => {
    try {
      await submitReview.mutateAsync({ event, body });
      setBody("");
      setOpen(false);
    } catch {
      // Error handled by mutation state
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-4 py-2 bg-[#39ff14]/10 border border-[#39ff14]/30 text-[#39ff14] rounded-md hover:bg-[#39ff14]/20 text-sm"
      >
        <MessageSquare className="w-4 h-4" />
        Review
        {pendingComments > 0 && (
          <span className="px-1.5 py-0.5 bg-[#00f0ff]/20 text-[#00f0ff] text-xs rounded-full">
            {pendingComments}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="border border-[#2a2a3a] rounded-xl bg-[#12121f] p-4 space-y-4">
      <h3 className="text-sm font-medium text-[#e0e0ff]">Submit Review</h3>

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Leave a review summary (optional for approvals)..."
        rows={4}
        className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm placeholder-[#8888aa]/50 focus:border-[#00f0ff]/50 focus:outline-none resize-y"
      />

      <div className="space-y-2">
        <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-[#16162a]">
          <input
            type="radio"
            name="review-event"
            checked={event === "COMMENT"}
            onChange={() => setEvent("COMMENT")}
            className="text-[#00f0ff]"
          />
          <MessageSquare className="w-4 h-4 text-[#8888aa]" />
          <div>
            <div className="text-sm text-[#e0e0ff]">Comment</div>
            <div className="text-xs text-[#8888aa]">
              General feedback without explicit approval
            </div>
          </div>
        </label>

        <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-[#16162a]">
          <input
            type="radio"
            name="review-event"
            checked={event === "APPROVE"}
            onChange={() => setEvent("APPROVE")}
            className="text-[#39ff14]"
          />
          <CheckCircle2 className="w-4 h-4 text-[#39ff14]" />
          <div>
            <div className="text-sm text-[#e0e0ff]">Approve</div>
            <div className="text-xs text-[#8888aa]">
              Approve these changes for merging
            </div>
          </div>
        </label>

        <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-[#16162a]">
          <input
            type="radio"
            name="review-event"
            checked={event === "REQUEST_CHANGES"}
            onChange={() => setEvent("REQUEST_CHANGES")}
            className="text-[#ff2d95]"
          />
          <XCircle className="w-4 h-4 text-[#ff2d95]" />
          <div>
            <div className="text-sm text-[#e0e0ff]">Request changes</div>
            <div className="text-xs text-[#8888aa]">
              Changes must be addressed before merging
            </div>
          </div>
        </label>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={handleSubmit}
          disabled={submitReview.isPending}
          className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium ${
            event === "APPROVE"
              ? "bg-[#39ff14]/20 border border-[#39ff14]/30 text-[#39ff14] hover:bg-[#39ff14]/30"
              : event === "REQUEST_CHANGES"
                ? "bg-[#ff2d95]/20 border border-[#ff2d95]/30 text-[#ff2d95] hover:bg-[#ff2d95]/30"
                : "bg-[#00f0ff]/20 border border-[#00f0ff]/30 text-[#00f0ff] hover:bg-[#00f0ff]/30"
          } disabled:opacity-50`}
        >
          {submitReview.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          Submit review
        </button>
        <button
          onClick={() => setOpen(false)}
          className="px-4 py-2 text-sm text-[#8888aa] hover:text-[#e0e0ff]"
        >
          Cancel
        </button>
        {submitReview.isError && (
          <p className="text-[#ff2d95] text-sm">{submitReview.error.message}</p>
        )}
      </div>
    </div>
  );
}
