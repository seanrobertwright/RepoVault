"use client";
import Link from "next/link";
import {
  GitPullRequest,
  CircleDot,
  GitCommit,
  Tag,
  MessageSquare,
} from "lucide-react";
import type { NotificationPriority } from "@/lib/notification-priority";

interface NotificationItemProps {
  id: string;
  reason: string;
  subject: {
    title: string;
    type: string;
    url: string;
  };
  repository: {
    full_name: string;
    owner: string;
    name: string;
  };
  unread: boolean;
  updated_at: string;
  priority: NotificationPriority;
  internalUrl: string;
  isInternalLink: boolean;
  onMarkAsRead?: (id: string) => void;
  compact?: boolean;
}

const PRIORITY_COLORS: Record<NotificationPriority, string> = {
  urgent: "bg-destructive",
  high: "bg-destructive",
  normal: "bg-primary",
  low: "bg-muted-foreground",
};

const REASON_STYLES: Record<string, { bg: string; border: string; text: string }> = {
  review_requested: {
    bg: "bg-destructive//10",
    border: "border-destructive/20",
    text: "text-destructive",
  },
  mention: {
    bg: "bg-destructive//10",
    border: "border-destructive//20",
    text: "text-destructive",
  },
  assign: {
    bg: "bg-destructive//10",
    border: "border-destructive//20",
    text: "text-destructive",
  },
  author: {
    bg: "bg-ring//10",
    border: "border-ring/20",
    text: "text-ring",
  },
  subscribed: {
    bg: "bg-primary//10",
    border: "border-primary/20",
    text: "text-primary",
  },
  comment: {
    bg: "bg-primary//10",
    border: "border-primary/20",
    text: "text-primary",
  },
  state_change: {
    bg: "bg-chart-5//10",
    border: "border-chart-5/20",
    text: "text-chart-5",
  },
};

const DEFAULT_REASON_STYLE = {
  bg: "bg-muted-foreground//10",
  border: "border-muted-foreground//20",
  text: "text-muted-foreground",
};

function SubjectIcon({ type }: { type: string }) {
  switch (type) {
    case "PullRequest":
      return <GitPullRequest className="w-3.5 h-3.5 text-primary" />;
    case "Issue":
      return <CircleDot className="w-3.5 h-3.5 text-chart-5" />;
    case "Commit":
      return <GitCommit className="w-3.5 h-3.5 text-ring" />;
    case "Release":
      return <Tag className="w-3.5 h-3.5 text-destructive" />;
    default:
      return <MessageSquare className="w-3.5 h-3.5 text-muted-foreground" />;
  }
}

function timeAgo(date: string): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  const intervals = [
    { label: "d", seconds: 86400 },
    { label: "h", seconds: 3600 },
    { label: "m", seconds: 60 },
  ];
  for (const { label, seconds: s } of intervals) {
    const count = Math.floor(seconds / s);
    if (count >= 1) return `${count}${label} ago`;
  }
  return "just now";
}

export function NotificationItem({
  id,
  reason,
  subject,
  repository,
  unread,
  updated_at,
  priority,
  internalUrl,
  isInternalLink,
  onMarkAsRead,
  compact = false,
}: NotificationItemProps) {
  const reasonStyle = REASON_STYLES[reason] || DEFAULT_REASON_STYLE;
  const reasonLabel = reason.replace(/_/g, " ");

  const handleClick = () => {
    if (unread && onMarkAsRead) {
      onMarkAsRead(id);
    }
  };

  const content = (
    <div
      className={`flex items-start gap-2.5 px-4 py-2.5 cursor-pointer transition-colors hover:bg-primary//5 ${
        unread ? "" : "opacity-60"
      }`}
      onClick={handleClick}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full flex-shrink-0 mt-1.5 ${PRIORITY_COLORS[priority]}`}
        title={priority}
      />
      <span className="flex-shrink-0 mt-0.5">
        <SubjectIcon type={subject.type} />
      </span>
      <div className="flex-1 min-w-0">
        <div className="text-sm text-foreground truncate">{subject.title}</div>
        <div className="flex items-center gap-1.5 mt-1">
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded ${reasonStyle.bg} border ${reasonStyle.border} ${reasonStyle.text}`}
          >
            {reasonLabel}
          </span>
          {!compact && (
            <span className="text-[10px] text-muted-foreground">
              {repository.full_name}
            </span>
          )}
          <span className="text-[10px] text-muted-foreground">
            {timeAgo(updated_at)}
          </span>
        </div>
      </div>
    </div>
  );

  if (isInternalLink) {
    return (
      <Link href={`${internalUrl}?reason=${reason}`}>
        {content}
      </Link>
    );
  }

  return (
    <a href={internalUrl} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  );
}
