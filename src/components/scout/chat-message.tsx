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
            ? "bg-[#ff2d95]/10 border-[#ff2d95]/30"
            : "bg-[#00f0ff]/10 border-[#00f0ff]/30"
        }`}
        style={{
          boxShadow: isUser
            ? "0 0 10px rgba(255,45,149,0.15)"
            : "0 0 10px rgba(0,240,255,0.15)",
        }}
      >
        {isUser ? (
          <User className="w-4 h-4 text-[#ff2d95]" />
        ) : (
          <Bot className="w-4 h-4 text-[#00f0ff]" />
        )}
      </div>

      {/* Message Bubble */}
      <div
        className={`max-w-[80%] rounded-xl px-4 py-3 ${
          isUser
            ? "bg-[#ff2d95]/10 border border-[#ff2d95]/20"
            : "bg-[#16162a] border border-[#00f0ff]/20"
        }`}
        style={{
          boxShadow: isUser
            ? "0 0 12px rgba(255,45,149,0.08)"
            : "0 0 12px rgba(0,240,255,0.08)",
        }}
      >
        <div className="text-sm text-[#e0e0ff] leading-relaxed whitespace-pre-wrap">
          {content}
        </div>
        <div
          className={`text-[10px] mt-2 ${
            isUser ? "text-[#ff2d95]/50 text-right" : "text-[#00f0ff]/50"
          }`}
        >
          {time}
        </div>
      </div>
    </div>
  );
}
