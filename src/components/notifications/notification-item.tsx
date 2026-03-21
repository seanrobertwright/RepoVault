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
  urgent: "bg-[#ff2d95]",
  high: "bg-[#ff6e27]",
  normal: "bg-[#00f0ff]",
  low: "bg-[#8888aa]",
};

const REASON_STYLES: Record<string, { bg: string; border: string; text: string }> = {
  review_requested: {
    bg: "bg-[#ff2d95]/10",
    border: "border-[#ff2d95]/20",
    text: "text-[#ff2d95]",
  },
  mention: {
    bg: "bg-[#ff6e27]/10",
    border: "border-[#ff6e27]/20",
    text: "text-[#ff6e27]",
  },
  assign: {
    bg: "bg-[#ff6e27]/10",
    border: "border-[#ff6e27]/20",
    text: "text-[#ff6e27]",
  },
  author: {
    bg: "bg-[#b44dff]/10",
    border: "border-[#b44dff]/20",
    text: "text-[#b44dff]",
  },
  subscribed: {
    bg: "bg-[#00f0ff]/10",
    border: "border-[#00f0ff]/20",
    text: "text-[#00f0ff]",
  },
  comment: {
    bg: "bg-[#00f0ff]/10",
    border: "border-[#00f0ff]/20",
    text: "text-[#00f0ff]",
  },
  state_change: {
    bg: "bg-[#39ff14]/10",
    border: "border-[#39ff14]/20",
    text: "text-[#39ff14]",
  },
};

const DEFAULT_REASON_STYLE = {
  bg: "bg-[#8888aa]/10",
  border: "border-[#8888aa]/20",
  text: "text-[#8888aa]",
};

function SubjectIcon({ type }: { type: string }) {
  switch (type) {
    case "PullRequest":
      return <GitPullRequest className="w-3.5 h-3.5 text-[#00f0ff]" />;
    case "Issue":
      return <CircleDot className="w-3.5 h-3.5 text-[#39ff14]" />;
    case "Commit":
      return <GitCommit className="w-3.5 h-3.5 text-[#b44dff]" />;
    case "Release":
      return <Tag className="w-3.5 h-3.5 text-[#ff6e27]" />;
    default:
      return <MessageSquare className="w-3.5 h-3.5 text-[#8888aa]" />;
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
      className={`flex items-start gap-2.5 px-4 py-2.5 cursor-pointer transition-colors hover:bg-[#00f0ff]/5 ${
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
        <div className="text-sm text-[#e0e0ff] truncate">{subject.title}</div>
        <div className="flex items-center gap-1.5 mt-1">
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded ${reasonStyle.bg} border ${reasonStyle.border} ${reasonStyle.text}`}
          >
            {reasonLabel}
          </span>
          {!compact && (
            <span className="text-[10px] text-[#8888aa]">
              {repository.full_name}
            </span>
          )}
          <span className="text-[10px] text-[#8888aa]">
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
