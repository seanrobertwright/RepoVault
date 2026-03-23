"use client";

import { Bot, User } from "lucide-react";

interface ChatMessageBubbleProps {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export function ChatMessageBubble({
  role,
  content,
  createdAt,
}: ChatMessageBubbleProps) {
  const isUser = role === "user";
  const time = new Date(createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div
      className={`flex items-start gap-3 ${isUser ? "flex-row-reverse" : ""}`}
    >
      {/* Avatar */}
      <div
        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
          isUser
            ? "bg-destructive//10 border-destructive/30"
            : "bg-primary//10 border-primary/30"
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
        className={`max-w-[80%] rounded-xl px-4 py-3 ${
          isUser
            ? "bg-destructive//10 border border-destructive/20"
            : "bg-card border border-primary/20"
        }`}
        style={{
          boxShadow: isUser
            ? "0 0 12px rgba(255,45,149,0.08)"
            : "0 0 12px rgba(0,240,255,0.08)",
        }}
      >
        <div className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">
          {content}
        </div>
        <div
          className={`text-[10px] mt-2 ${
            isUser ? "text-destructive/50 text-right" : "text-primary/50"
          }`}
        >
          {time}
        </div>
      </div>
    </div>
  );
}
