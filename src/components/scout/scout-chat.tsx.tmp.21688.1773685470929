"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Bot,
  Send,
  Plus,
  Trash2,
  MessageSquare,
  Loader2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { ChatMessageBubble } from "./chat-message";
import { RepoSuggestionCard } from "./repo-suggestion-card";

interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  _count?: { messages: number };
}

interface RepoSuggestion {
  repo: {
    githubId: number;
    fullName: string;
    name: string;
    owner: string;
    description: string | null;
    url: string;
    language: string | null;
    stargazersCount: number;
    forksCount: number;
  };
  why: string;
  relevanceScore: number;
  relevantFeatures: string[];
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  repoResults?: RepoSuggestion[] | string | null;
  createdAt: string;
}

export function ScoutChat() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [userRepoFullNames, setUserRepoFullNames] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Scroll to bottom when messages change
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Load sessions on mount
  useEffect(() => {
    fetchSessions();
  }, []);

  // Fetch user's repo list for collection badges
  useEffect(() => {
    fetch("/api/repos?limit=9999")
      .then((res) => res.json())
      .then((data) => {
        if (data.repos && Array.isArray(data.repos)) {
          setUserRepoFullNames(new Set(data.repos.map((r: any) => r.fullName)));
        }
      })
      .catch(() => {}); // Silent fail -- badges just won't show
  }, []);

  async function fetchSessions() {
    try {
      const res = await fetch("/api/chat");
      if (res.ok) {
        const data = await res.json();
        setSessions(data);
      }
    } catch (err) {
      console.error("Failed to fetch sessions:", err);
    }
  }

  async function createSession() {
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "New Chat" }),
      });
      if (res.ok) {
        const newSession = await res.json();
        setSessions((prev) => [newSession, ...prev]);
        setActiveSessionId(newSession.id);
        setMessages([]);
        setError(null);
        inputRef.current?.focus();
      }
    } catch (err) {
      console.error("Failed to create session:", err);
    }
  }

  async function deleteSession(sessionId: string) {
    try {
      const res = await fetch(`/api/chat/${sessionId}`, { method: "DELETE" });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
        if (activeSessionId === sessionId) {
          setActiveSessionId(null);
          setMessages([]);
        }
      }
    } catch (err) {
      console.error("Failed to delete session:", err);
    }
  }

  async function loadSession(sessionId: string) {
    setIsLoading(true);
    setError(null);
    setActiveSessionId(sessionId);
    try {
      const res = await fetch(`/api/chat/${sessionId}`);
      if (res.ok) {
        const data = await res.json();
        const parsedMessages = data.messages.map((m: any) => ({
          ...m,
          repoResults:
            typeof m.repoResults === "string"
              ? JSON.parse(m.repoResults)
              : m.repoResults,
        }));
        setMessages(parsedMessages);
      }
    } catch (err) {
      console.error("Failed to load session:", err);
      setError("Failed to load chat history.");
    } finally {
      setIsLoading(false);
    }
  }

  async function sendMessage() {
    if (!inputValue.trim() || isSending) return;

    // Create session if none active
    let sessionId = activeSessionId;
    if (!sessionId) {
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "New Chat" }),
        });
        if (res.ok) {
          const newSession = await res.json();
          setSessions((prev) => [newSession, ...prev]);
          sessionId = newSession.id;
          setActiveSessionId(sessionId);
        } else {
          setError("Failed to create chat session.");
          return;
        }
      } catch {
        setError("Failed to create chat session.");
        return;
      }
    }

    const userContent = inputValue.trim();
    setInputValue("");
    setIsSending(true);
    setError(null);

    // Optimistically add user message
    const tempUserMsg: ChatMessage = {
      id: "temp-user-" + Date.now(),
      role: "user",
      content: userContent,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const res = await fetch(`/api/chat/${sessionId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: userContent }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to send message");
      }

      const data = await res.json();

      // Update collection membership from API response
      if (data.userRepoFullNames) {
        setUserRepoFullNames(new Set(data.userRepoFullNames));
      }

      // Replace temp message with real one and add assistant response
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempUserMsg.id);
        return [
          ...withoutTemp,
          data.userMessage,
          {
            ...data.assistantMessage,
            repoResults:
              typeof data.assistantMessage.repoResults === "string"
                ? JSON.parse(data.assistantMessage.repoResults)
                : data.assistantMessage.repoResults,
          },
        ];
      });

      // Update session title in sidebar
      fetchSessions();
    } catch (err: any) {
      setError(err.message);
      // Remove optimistic message on error
      setMessages((prev) => prev.filter((m) => m.id !== tempUserMsg.id));
    } finally {
      setIsSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  return (
    <div className="flex h-[calc(100vh-3rem)] -m-6 lg:-m-8">
      {/* Chat Sessions Sidebar */}
      <div
        className={`${
          sidebarOpen ? "w-72" : "w-0"
        } transition-all duration-300 overflow-hidden border-r border-[#ff2d95]/20 bg-[#12121f] flex flex-col shrink-0`}
      >
        <div className="p-3 border-b border-[#ff2d95]/20">
          <button
            onClick={createSession}
            className="flex items-center gap-2 w-full px-3 py-2.5 rounded-lg bg-[#ff2d95]/10 hover:bg-[#ff2d95]/20 border border-[#ff2d95]/30 text-[#ff2d95] text-sm font-medium transition-all"
            style={{
              boxShadow: "0 0 15px rgba(255, 45, 149, 0.1)",
            }}
          >
            <Plus className="w-4 h-4" />
            New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          {sessions.length === 0 ? (
            <div className="px-4 py-8 text-center text-[#8888aa] text-xs">
              No chat history yet.
              <br />
              Start a new conversation!
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className={`group flex items-center gap-2 mx-2 mb-1 px-3 py-2.5 rounded-lg cursor-pointer transition-all duration-200 ${
                  activeSessionId === s.id
                    ? "bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff]"
                    : "border border-transparent text-[#8888aa] hover:text-[#e0e0ff] hover:bg-[#e0e0ff]/5 hover:border-[#e0e0ff]/10"
                }`}
                onClick={() => loadSession(s.id)}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span className="text-sm truncate flex-1">{s.title}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteSession(s.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:text-[#ff2d95] transition-all"
                  title="Delete chat"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* Chat Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#ff2d95]/20 bg-[#12121f]/80 backdrop-blur-sm shrink-0">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 text-[#8888aa] hover:text-[#e0e0ff] hover:bg-[#e0e0ff]/10 rounded-md transition-colors"
            title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
          >
            {sidebarOpen ? (
              <ChevronLeft className="w-5 h-5" />
            ) : (
              <ChevronRight className="w-5 h-5" />
            )}
          </button>
          <div className="flex items-center gap-2">
            <Bot
              className="w-6 h-6 text-[#00f0ff]"
              style={{ filter: "drop-shadow(0 0 8px rgba(0,240,255,0.5))" }}
            />
            <h1
              className="text-lg font-bold text-[#00f0ff] tracking-wide"
              style={{ textShadow: "0 0 12px rgba(0, 240, 255, 0.4)" }}
            >
              AI Repo Scout
            </h1>
          </div>
          <span className="text-xs text-[#8888aa] ml-2">
            Describe what you want to build
          </span>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          {messages.length === 0 && !isLoading ? (
            <WelcomeScreen onExampleClick={(text) => {
              setInputValue(text);
              inputRef.current?.focus();
            }} />
          ) : isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 text-[#00f0ff] animate-spin" />
            </div>
          ) : (
            <div className="max-w-4xl mx-auto flex flex-col gap-6">
              {messages.map((msg) => (
                <div key={msg.id}>
                  <ChatMessageBubble
                    role={msg.role}
                    content={msg.content}
                    createdAt={msg.createdAt}
                  />
                  {msg.role === "assistant" &&
                    msg.repoResults &&
                    Array.isArray(msg.repoResults) &&
                    msg.repoResults.length > 0 && (
                      <div className="ml-10 mt-3 flex flex-col gap-3">
                        {(msg.repoResults as RepoSuggestion[]).map(
                          (suggestion, idx) => (
                            <RepoSuggestionCard
                              key={`${msg.id}-repo-${idx}`}
                              suggestion={suggestion}
                              isInCollection={userRepoFullNames.has(suggestion.repo.fullName)}
                            />
                          )
                        )}
                      </div>
                    )}
                </div>
              ))}

              {isSending && (
                <div className="flex items-start gap-3 ml-1">
                  <div
                    className="w-8 h-8 rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 flex items-center justify-center shrink-0"
                  >
                    <Bot className="w-4 h-4 text-[#00f0ff]" />
                  </div>
                  <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-[#16162a] border border-[#00f0ff]/20">
                    <div className="flex gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full bg-[#00f0ff] animate-bounce"
                        style={{ animationDelay: "0ms" }}
                      />
                      <span
                        className="w-2 h-2 rounded-full bg-[#00f0ff] animate-bounce"
                        style={{ animationDelay: "150ms" }}
                      />
                      <span
                        className="w-2 h-2 rounded-full bg-[#00f0ff] animate-bounce"
                        style={{ animationDelay: "300ms" }}
                      />
                    </div>
                    <span className="text-sm text-[#8888aa] ml-2">
                      Searching GitHub and analyzing repos...
                    </span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mx-4 mb-2 px-4 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-red-400 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              className="ml-auto text-red-400/60 hover:text-red-400"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Input Area */}
        <div className="px-4 pb-4 pt-2 border-t border-[#ff2d95]/10 bg-[#0a0a14] shrink-0">
          <div className="max-w-4xl mx-auto flex gap-3">
            <div className="flex-1 relative">
              <textarea
                ref={inputRef}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Describe what you want to build... (e.g., 'I want to build a real-time dashboard using React and WebSockets')"
                rows={1}
                className="w-full resize-none rounded-xl bg-[#16162a] border border-[#b44dff]/30 text-[#e0e0ff] placeholder-[#8888aa]/60 px-4 py-3 pr-12 text-sm focus:outline-none focus:border-[#00f0ff]/60 focus:shadow-[0_0_15px_rgba(0,240,255,0.15)] transition-all"
                style={{
                  minHeight: "44px",
                  maxHeight: "120px",
                }}
                onInput={(e) => {
                  const target = e.target as HTMLTextAreaElement;
                  target.style.height = "auto";
                  target.style.height =
                    Math.min(target.scrollHeight, 120) + "px";
                }}
              />
            </div>
            <button
              onClick={sendMessage}
              disabled={!inputValue.trim() || isSending}
              className="px-4 py-3 rounded-xl bg-[#00f0ff]/10 hover:bg-[#00f0ff]/20 border border-[#00f0ff]/30 text-[#00f0ff] disabled:opacity-30 disabled:cursor-not-allowed transition-all self-end"
              style={{
                boxShadow: inputValue.trim()
                  ? "0 0 15px rgba(0,240,255,0.15)"
                  : "none",
              }}
              title="Send message"
            >
              {isSending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function WelcomeScreen({ onExampleClick }: { onExampleClick: (text: string) => void }) {
  const examples = [
    {
      icon: "🚀",
      text: "I want to build a real-time dashboard using React and WebSockets",
    },
    {
      icon: "🤖",
      text: "Build a CLI tool in Rust that manages Docker containers",
    },
    {
      icon: "🛒",
      text: "Create an e-commerce platform with Next.js, Stripe, and Tailwind",
    },
    {
      icon: "📱",
      text: "Build a mobile app with React Native and Firebase",
    },
  ];

  return (
    <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto text-center px-4">
      <div
        className="w-16 h-16 rounded-2xl bg-[#00f0ff]/10 border border-[#00f0ff]/30 flex items-center justify-center mb-6"
        style={{ boxShadow: "0 0 30px rgba(0,240,255,0.15)" }}
      >
        <Search
          className="w-8 h-8 text-[#00f0ff]"
          style={{ filter: "drop-shadow(0 0 8px rgba(0,240,255,0.6))" }}
        />
      </div>
      <h2
        className="text-2xl font-bold text-[#e0e0ff] mb-3"
        style={{ textShadow: "0 0 20px rgba(0,240,255,0.2)" }}
      >
        AI Repo Scout
      </h2>
      <p className="text-[#8888aa] text-sm mb-8 max-w-md leading-relaxed">
        Describe what you want to build and I will search GitHub for repositories
        that provide background, examples, or starter code. I will explain
        exactly why each repo is relevant to your project.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
        {examples.map((ex, i) => (
          <button
            key={i}
            onClick={() => onExampleClick(ex.text)}
            className="text-left px-4 py-3 rounded-xl bg-[#16162a] border border-[#b44dff]/20 text-[#e0e0ff] text-sm hover:border-[#00f0ff]/40 hover:bg-[#16162a]/80 hover:shadow-[0_0_15px_rgba(0,240,255,0.08)] transition-all group"
          >
            <span className="mr-2">{ex.icon}</span>
            <span className="text-[#8888aa] group-hover:text-[#e0e0ff] transition-colors">
              {ex.text}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
