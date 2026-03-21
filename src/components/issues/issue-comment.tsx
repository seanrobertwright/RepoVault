"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
interface GitHubComment {
  id: number;
  body: string;
  user: { login: string; avatar_url: string };
  author_association?: string;
  created_at: string;
  reactions?: Record<string, number>;
}

interface IssueCommentProps {
  comment: GitHubComment;
}

function timeAgo(date: string): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  const intervals = [
    { label: "year", seconds: 31536000 },
    { label: "month", seconds: 2592000 },
    { label: "day", seconds: 86400 },
    { label: "hour", seconds: 3600 },
    { label: "minute", seconds: 60 },
  ];
  for (const { label, seconds: s } of intervals) {
    const count = Math.floor(seconds / s);
    if (count >= 1) return `${count} ${label}${count > 1 ? "s" : ""} ago`;
  }
  return "just now";
}

const ASSOCIATION_BADGES = ["OWNER", "MEMBER", "COLLABORATOR"];

const REACTION_EMOJI: Record<string, string> = {
  "+1": "\uD83D\uDC4D",
  "-1": "\uD83D\uDC4E",
  laugh: "\uD83D\uDE04",
  hooray: "\uD83C\uDF89",
  confused: "\uD83D\uDE15",
  heart: "\u2764\uFE0F",
  rocket: "\uD83D\uDE80",
  eyes: "\uD83D\uDC40",
};

export function IssueComment({ comment }: IssueCommentProps) {
  const reactions = comment.reactions;
  const hasReactions = reactions && Object.entries(REACTION_EMOJI).some(
    ([key]) => (reactions as unknown as Record<string, number>)[key] > 0
  );

  return (
    <div className="flex gap-3 py-4 border-b border-[#2a2a3a] last:border-b-0">
      {/* Avatar */}
      <img
        src={comment.user.avatar_url}
        alt={comment.user.login}
        className="w-8 h-8 rounded-full border border-[#2a2a3a] flex-shrink-0"
      />

      <div className="flex-1 min-w-0">
        {/* Header */}
        <div className="flex items-center gap-2 flex-wrap mb-2">
          <span className="text-sm font-medium text-[#e0e0ff]">
            {comment.user.login}
          </span>
          {comment.author_association &&
            ASSOCIATION_BADGES.includes(comment.author_association) && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full border border-[#2a2a3a] text-[#8888aa] uppercase tracking-wider">
                {comment.author_association.toLowerCase()}
              </span>
            )}
          <span className="text-xs text-[#8888aa]">
            {timeAgo(comment.created_at)}
          </span>
        </div>

        {/* Body */}
        <div className="prose prose-sm prose-invert max-w-none overflow-x-auto break-words text-[#e0e0ff]/90 [&_a]:text-[#00f0ff] [&_a:hover]:text-[#00f0ff]/80 [&_code]:bg-[#16162a] [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-[#ff2d95] [&_code]:break-all [&_pre]:bg-[#16162a] [&_pre]:border [&_pre]:border-[#2a2a3a] [&_pre]:rounded-lg [&_pre]:overflow-x-auto [&_blockquote]:border-l-[#2a2a3a] [&_hr]:border-[#2a2a3a] [&_table]:border-collapse [&_th]:border [&_th]:border-[#2a2a3a] [&_th]:px-3 [&_th]:py-1 [&_td]:border [&_td]:border-[#2a2a3a] [&_td]:px-3 [&_td]:py-1 [&_img]:max-w-full [&_img]:rounded">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {comment.body}
          </ReactMarkdown>
        </div>

        {/* Reactions */}
        {hasReactions && (
          <div className="flex items-center gap-1.5 mt-2 flex-wrap">
            {Object.entries(REACTION_EMOJI).map(([key, emoji]) => {
              const count = (reactions as unknown as Record<string, number>)[key];
              if (!count || count <= 0) return null;
              return (
                <span
                  key={key}
                  className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-[#16162a] border border-[#2a2a3a] text-[#8888aa]"
                >
                  {emoji} {count}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
