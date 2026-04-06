"use client";

import { useState } from "react";
import { Bot, User, ChevronDown, ChevronRight } from "lucide-react";

interface ChatMessageBubbleProps {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  /** Override default collapsed state for assistant messages */
  defaultExpanded?: boolean;
}

/** Strip internal tool-call/result XML and excessive whitespace from AI output */
function cleanContent(text: string): string {
  return text
    // Remove <tool_call>...</tool_call> blocks
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/g, "")
    // Remove <tool_call_result>...</tool_call_result> blocks
    .replace(/<tool_call_result>[\s\S]*?<\/tool_call_result>/g, "")
    // Remove "Tool results:" sections with JSON blobs
    .replace(/Tool results:\n[\s\S]*?(?=\n\n[A-Z]|\n\n\*|$)/g, "")
    // Collapse 3+ consecutive newlines to 2
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function ChatMessageBubble({
  role,
  content,
  createdAt,
  defaultExpanded,
}: ChatMessageBubbleProps) {
  const isUser = role === "user";
  const [expanded, setExpanded] = useState(defaultExpanded ?? isUser);
  const time = new Date(createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  const cleaned = isUser ? content : cleanContent(content);

  // Don't render empty assistant messages (all content was tool noise)
  if (!isUser && !cleaned) return null;

  return (
    <div
      className={`flex items-start gap-3 ${isUser ? "flex-row-reverse" : ""}`}
    >
      {/* Avatar */}
      <div
        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
          isUser
            ? "bg-destructive/10 border-destructive/30"
            : "bg-primary/10 border-primary/30"
        }`}
        style={{
          boxShadow: isUser
            ? "0 0 10px rgba(255,45,149,0.15)"
            : "0 0 10px rgba(0,240,255,0.15)",
        }}
      >
        {isUser ? (
          <User className="w-4 h-4 text-destructive" />
        ) : (
          <Bot className="w-4 h-4 text-primary" />
        )}
      </div>

      {/* Message Bubble */}
      <div
        className={`max-w-[80%] min-w-0 rounded-xl ${
          isUser
            ? "bg-destructive/10 border border-destructive/20"
            : "bg-card border border-primary/20"
        }`}
        style={{
          boxShadow: isUser
            ? "0 0 12px rgba(255,45,149,0.08)"
            : "0 0 12px rgba(0,240,255,0.08)",
        }}
      >
        {/* Collapsible header for assistant messages */}
        {!isUser && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="w-full flex items-center gap-2 px-4 py-2 text-[10px] font-medium text-primary/60 hover:text-primary/80 transition-colors"
          >
            {expanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
            <span className="font-bold">SUMMARY</span> {expanded ? "Click to collapse" : "Click to expand"}
            <span className="ml-auto">{time}</span>
          </button>
        )}

        {/* Content */}
        {(isUser || expanded) && (
          <div className={`px-4 ${isUser ? "py-3" : "pb-3"}`}>
            <div className="text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
              {cleaned}
            </div>
            {isUser && (
              <div className="text-[10px] mt-2 text-destructive/50 text-right">
                {time}
              </div>
            )}
          </div>
        )}

        {/* Collapsed preview for assistant */}
        {!isUser && !expanded && (
          <div className="px-4 pb-3">
            <div className="text-sm text-muted-foreground line-clamp-2 break-words">
              {cleaned}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
