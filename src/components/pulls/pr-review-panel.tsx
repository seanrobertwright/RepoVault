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
        className="flex items-center gap-2 px-4 py-2 bg-chart-5//10 border border-chart-5/30 text-chart-5 rounded-md hover:bg-chart-5//20 text-sm"
      >
        <MessageSquare className="w-4 h-4" />
        Review
        {pendingComments > 0 && (
          <span className="px-1.5 py-0.5 bg-primary//20 text-primary text-xs rounded-full">
            {pendingComments}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="border border-border rounded-xl bg-secondary p-4 space-y-4">
      <h3 className="text-sm font-medium text-foreground">Submit Review</h3>

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Leave a review summary (optional for approvals)..."
        rows={4}
        className="w-full px-3 py-2 bg-card border border-border rounded-md text-foreground text-sm placeholder-muted-foreground/50 focus:border-primary/50 focus:outline-none resize-y"
      />

      <div className="space-y-2">
        <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-card">
          <input
            type="radio"
            name="review-event"
            checked={event === "COMMENT"}
            onChange={() => setEvent("COMMENT")}
            className="text-primary"
          />
          <MessageSquare className="w-4 h-4 text-muted-foreground" />
          <div>
            <div className="text-sm text-foreground">Comment</div>
            <div className="text-xs text-muted-foreground">
              General feedback without explicit approval
            </div>
          </div>
        </label>

        <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-card">
          <input
            type="radio"
            name="review-event"
            checked={event === "APPROVE"}
            onChange={() => setEvent("APPROVE")}
            className="text-chart-5"
          />
          <CheckCircle2 className="w-4 h-4 text-chart-5" />
          <div>
            <div className="text-sm text-foreground">Approve</div>
            <div className="text-xs text-muted-foreground">
              Approve these changes for merging
            </div>
          </div>
        </label>

        <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-card">
          <input
            type="radio"
            name="review-event"
            checked={event === "REQUEST_CHANGES"}
            onChange={() => setEvent("REQUEST_CHANGES")}
            className="text-destructive"
          />
          <XCircle className="w-4 h-4 text-destructive" />
          <div>
            <div className="text-sm text-foreground">Request changes</div>
            <div className="text-xs text-muted-foreground">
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
              ? "bg-chart-5//20 border border-chart-5/30 text-chart-5 hover:bg-chart-5//30"
              : event === "REQUEST_CHANGES"
                ? "bg-destructive//20 border border-destructive/30 text-destructive hover:bg-destructive//30"
                : "bg-primary//20 border border-primary/30 text-primary hover:bg-primary//30"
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
          className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground"
        >
          Cancel
        </button>
        {submitReview.isError && (
          <p className="text-destructive text-sm">{submitReview.error.message}</p>
        )}
      </div>
    </div>
  );
}
