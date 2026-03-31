"use client";
import { useMemo } from "react";
import {
  GitCommit,
  CheckCircle2,
  XCircle,
  MessageSquare,
  Eye,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface TimelineEvent {
  type: "review" | "comment" | "commit";
  id: number | string;
  timestamp: string;
  user?: { login: string; avatar_url: string } | null;
  body?: string;
  state?: string;
  sha?: string;
}

interface PRTimelineProps {
  reviews: Array<{
    id: number;
    user: { login: string; avatar_url: string } | null;
    state: string;
    body: string;
    submitted_at: string;
  }>;
}

export function PRTimeline({ reviews }: PRTimelineProps) {
  const events = useMemo(() => {
    const items: TimelineEvent[] = [];

    reviews.forEach((r) => {
      items.push({
        type: "review",
        id: r.id,
        timestamp: r.submitted_at,
        user: r.user,
        body: r.body,
        state: r.state,
      });
    });

    return items.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
  }, [reviews]);

  if (events.length === 0) {
    return (
      <div className="text-sm text-muted-foreground py-4 text-center">
        No review activity yet
      </div>
    );
  }

  const reviewIcon = (state: string) => {
    switch (state) {
      case "APPROVED":
        return <CheckCircle2 className="w-4 h-4 text-chart-5" />;
      case "CHANGES_REQUESTED":
        return <XCircle className="w-4 h-4 text-destructive" />;
      case "COMMENTED":
        return <MessageSquare className="w-4 h-4 text-primary" />;
      default:
        return <Eye className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const reviewLabel = (state: string) => {
    switch (state) {
      case "APPROVED":
        return "approved these changes";
      case "CHANGES_REQUESTED":
        return "requested changes";
      case "COMMENTED":
        return "reviewed";
      case "DISMISSED":
        return "dismissed a review";
      default:
        return "reviewed";
    }
  };

  return (
    <div className="space-y-4">
      {events.map((event) => (
        <div key={`${event.type}-${event.id}`} className="flex gap-3">
          <div className="flex flex-col items-center">
            <div className="p-1.5 bg-card rounded-full border border-border">
              {event.type === "review" && reviewIcon(event.state || "")}
              {event.type === "commit" && (
                <GitCommit className="w-4 h-4 text-ring" />
              )}
              {event.type === "comment" && (
                <MessageSquare className="w-4 h-4 text-primary" />
              )}
            </div>
            <div className="flex-1 w-px bg-muted mt-1" />
          </div>

          <div className="flex-1 pb-4">
            <div className="flex items-center gap-2 text-sm">
              {event.user && (
                <>
                  <img
                    src={event.user.avatar_url}
                    alt={event.user.login}
                    className="w-5 h-5 rounded-full"
                  />
                  <span className="font-medium text-foreground">
                    {event.user.login}
                  </span>
                </>
              )}
              {event.type === "review" && (
                <span className="text-muted-foreground">
                  {reviewLabel(event.state || "")}
                </span>
              )}
              <span className="text-xs text-muted-foreground ml-auto">
                {new Date(event.timestamp).toLocaleDateString()}
              </span>
            </div>

            {event.body && (
              <div className="mt-2 p-3 bg-card/50 border border-border rounded-md prose prose-invert prose-sm max-w-none">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {event.body}
                </ReactMarkdown>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
