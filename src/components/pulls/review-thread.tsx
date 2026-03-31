"use client";
import { useState } from "react";
import { MessageSquare, CheckCircle2, Circle, Loader2 } from "lucide-react";
import { InlineCommentForm } from "./inline-comment-form";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface Comment {
  id: number;
  body: string;
  user: { login: string; avatar_url: string } | null;
  created_at: string;
  in_reply_to_id?: number;
}

interface ReviewThreadProps {
  comments: Comment[];
  resolved?: boolean;
  onReply: (body: string) => Promise<void>;
  onResolve?: () => Promise<void>;
  isReplyPending?: boolean;
}

export function ReviewThread({
  comments,
  resolved = false,
  onReply,
  onResolve,
  isReplyPending = false,
}: ReviewThreadProps) {
  const [showReply, setShowReply] = useState(false);
  const [isResolving, setIsResolving] = useState(false);

  const handleResolve = async () => {
    if (!onResolve) return;
    setIsResolving(true);
    try {
      await onResolve();
    } finally {
      setIsResolving(false);
    }
  };

  return (
    <div
      className={`border rounded-md my-2 ${
        resolved
          ? "border-border bg-secondary/50 opacity-60"
          : "border-primary/20 bg-secondary"
      }`}
    >
      {/* Comments */}
      <div className="divide-y divide-border">
        {comments.map((comment) => (
          <div key={comment.id} className="px-3 py-2">
            <div className="flex items-center gap-2 mb-1">
              {comment.user && (
                <>
                  <img
                    src={comment.user.avatar_url}
                    alt={comment.user.login}
                    className="w-5 h-5 rounded-full"
                  />
                  <span className="text-sm font-medium text-primary">
                    {comment.user.login}
                  </span>
                </>
              )}
              <span className="text-xs text-muted-foreground">
                {new Date(comment.created_at).toLocaleDateString()}
              </span>
            </div>
            <div className="prose prose-invert prose-sm max-w-none text-foreground">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {comment.body}
              </ReactMarkdown>
            </div>
          </div>
        ))}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 px-3 py-2 border-t border-border">
        {!showReply && (
          <button
            onClick={() => setShowReply(true)}
            className="flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground hover:text-primary"
          >
            <MessageSquare className="w-3 h-3" />
            Reply
          </button>
        )}
        {onResolve && (
          <button
            onClick={handleResolve}
            disabled={isResolving}
            className="flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground hover:text-chart-5 ml-auto"
          >
            {isResolving ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : resolved ? (
              <Circle className="w-3 h-3" />
            ) : (
              <CheckCircle2 className="w-3 h-3" />
            )}
            {resolved ? "Unresolve" : "Resolve"}
          </button>
        )}
      </div>

      {/* Reply Form */}
      {showReply && (
        <InlineCommentForm
          onSubmit={async (body) => {
            await onReply(body);
            setShowReply(false);
          }}
          onCancel={() => setShowReply(false)}
          placeholder="Reply to this thread..."
          isPending={isReplyPending}
        />
      )}
    </div>
  );
}
