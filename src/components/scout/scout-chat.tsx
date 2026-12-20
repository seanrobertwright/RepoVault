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
  Star,
  GitFork,
  BookmarkPlus,
  Check,
  ChevronDown,
  Sparkles,
  Square,
  Pencil,
} from "lucide-react";
import { useScoutStream } from "@/hooks/use-scout-stream";
import { ChatMessageBubble } from "./chat-message";
import { ApprovalPrompt } from "./approval-prompt";
import { DraggableRepoCard } from "@/components/dnd/draggable-repo-card";
import type { RepoCardData } from "@/components/dashboard/repo-card";
import { suggestionToCardData } from "@/lib/card-adapters";
import { GitHubViewerPane } from "@/components/github-viewer/GitHubViewerPane";
import { AddToProjectButton } from "@/components/projects/add-to-project-button";
import { SortDropdown } from "@/components/dashboard/sort-dropdown";
import { useDashboardStore } from "@/stores/dashboard-store";
import type { SortOption } from "@/lib/sort-repos";
import { focusOnMount } from "@/lib/a11y";
import { Link } from "@/shell/link";
import type {
  ChatMessage as SavedChatMessage,
  ChatRename,
  ChatSession,
  ChatSessionWithCount,
  ChatWithMessages,
  CollectionWithCount,
  GitHubRepoName,
  NewChat,
  RepoList,
  ScoutPage,
  ScoutSuggestion,
  SuggestedRepo,
} from "@/generated/api-types";

const COMPOSER_BUTTON =
  "px-4 py-3 rounded-xl bg-primary/10 hover:bg-primary/20 border border-primary/30 text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all self-end";

/** A chat in the list. One made on this page has no count until the list is fetched again. */
type ListedChat = ChatSession & Partial<Pick<ChatSessionWithCount, "_count">>;

/** A message as the page shows it, with its suggestions read from their JSON text. */
type ChatMessage = Omit<SavedChatMessage, "role" | "repoResults" | "sessionId"> & {
  role: "user" | "assistant";
  repoResults: ScoutSuggestion[] | null;
};

/** The chat's messages, with each answer's suggestions read. */
function shownMessages(chat: ChatWithMessages): ChatMessage[] {
  return chat.messages.map((message) => ({
    id: message.id,
    role: message.role === "assistant" ? "assistant" : "user",
    content: message.content,
    createdAt: message.createdAt,
    repoResults: message.repoResults ? (JSON.parse(message.repoResults) as ScoutSuggestion[]) : null,
  }));
}

type Collection = Pick<CollectionWithCount, "id" | "name" | "color">;

/** Sort suggestions by the current sort preference using repo fields directly */
function sortSuggestions(suggestions: ScoutSuggestion[], sort: SortOption): ScoutSuggestion[] {
  return [...suggestions].sort((a, b) => {
    switch (sort) {
      case "name-asc":
        return a.repo.name.localeCompare(b.repo.name);
      case "name-desc":
        return b.repo.name.localeCompare(a.repo.name);
      case "stars":
        return b.repo.stargazersCount - a.repo.stargazersCount;
      case "forks":
        return b.repo.forksCount - a.repo.forksCount;
      case "activity":
        // Suggestions don't have lastActivityAt, fall back to name sort
        return a.repo.name.localeCompare(b.repo.name);
    }
  });
}

export function ScoutChat() {
  const [sessions, setSessions] = useState<ListedChat[]>([]);
  const [webSearch, setWebSearch] = useState(true);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [userRepoFullNames, setUserRepoFullNames] = useState<Set<string>>(new Set());
  const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const { sortPreference, setSortPreference } = useDashboardStore();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // The same as activeSessionId, for answers that arrive after the user has moved on.
  const activeSessionRef = useRef<string | null>(null);

  const {
    sessionId: streamSessionId,
    isStreaming: isAnyStreaming,
    streamedText,
    toolStatus,
    repos: streamedRepos,
    error: anyStreamError,
    approval: anyApproval,
    notice: anyNotice,
    sendMessage: streamSend,
    cancel: cancelStream,
    answerApproval,
  } = useScoutStream();
  const isStreamShown = streamSessionId === activeSessionId;
  const isStreaming = isStreamShown && isAnyStreaming;
  const streamError = isStreamShown ? anyStreamError : null;
  const approval = isStreamShown ? anyApproval : null;
  // Kept after the answer, until the next question.
  const notice = isStreamShown ? anyNotice : null;
  // An answer that stopped with an error keeps what had arrived, until the next question.
  const isPartialAnswerShown = isStreamShown && !isAnyStreaming && anyStreamError !== null && streamedText !== "";

  const activateSession = useCallback((sessionId: string | null) => {
    activeSessionRef.current = sessionId;
    setActiveSessionId(sessionId);
    setIsLoading(false);
  }, []);

  const handleViewerClose = useCallback(() => setSelectedRepo(null), []);

  const handleCardClick = useCallback((repo: RepoCardData) => {
    setSelectedRepo(repo);
  }, []);

  // Scroll to bottom when messages change
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamedText, scrollToBottom]);

  // Load sessions on mount
  useEffect(() => {
    fetchSessions();
  }, []);

  // Whether Scout can search the web, so the page can say how to turn it on.
  useEffect(() => {
    fetch("/api/pages/scout")
      .then((res) => (res.ok ? (res.json() as Promise<ScoutPage>) : null))
      .then((page) => {
        if (page) setWebSearch(page.webSearch);
      })
      .catch(() => {}); // Silent fail -- the note just won't show
  }, []);

  // Fetch user's repo list for collection badges
  useEffect(() => {
    fetch("/api/repos?limit=9999")
      .then((res) => res.json() as Promise<RepoList>)
      .then((data) => {
        if (Array.isArray(data.repos)) {
          setUserRepoFullNames(new Set(data.repos.map((r) => r.fullName)));
        }
      })
      .catch(() => {}); // Silent fail -- badges just won't show
  }, []);

  async function fetchSessions() {
    try {
      const res = await fetch("/api/chat");
      if (res.ok) {
        const data = (await res.json()) as ChatSessionWithCount[];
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
        body: JSON.stringify({ title: "New Chat" } satisfies NewChat),
      });
      if (res.ok) {
        const newSession = (await res.json()) as ChatSession;
        setSessions((prev) => [newSession, ...prev]);
        activateSession(newSession.id);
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
        if (activeSessionRef.current === sessionId) {
          activateSession(null);
          setMessages([]);
        }
      }
    } catch (err) {
      console.error("Failed to delete session:", err);
    }
  }

  function startRenaming(sessionId: string, currentTitle: string) {
    setEditingSessionId(sessionId);
    setEditingTitle(currentTitle);
  }

  async function submitRename(sessionId: string) {
    const newTitle = editingTitle.trim();
    setEditingSessionId(null);
    if (!newTitle) return;
    try {
      const res = await fetch(`/api/chat/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle } satisfies ChatRename),
      });
      if (res.ok) {
        setSessions((prev) =>
          prev.map((s) => (s.id === sessionId ? { ...s, title: newTitle } : s))
        );
      }
    } catch (err) {
      console.error("Failed to rename session:", err);
    }
  }

  async function loadSession(sessionId: string) {
    activateSession(sessionId);
    setIsLoading(true);
    setError(null);
    const isActive = () => activeSessionRef.current === sessionId;
    try {
      const res = await fetch(`/api/chat/${sessionId}`);
      if (res.ok) {
        const data = (await res.json()) as ChatWithMessages;
        if (isActive()) setMessages(shownMessages(data));
      }
    } catch (err) {
      console.error("Failed to load session:", err);
      if (isActive()) setError("Failed to load chat history.");
    } finally {
      if (isActive()) setIsLoading(false);
    }
  }

  const sendMessage = useCallback(async () => {
    const userContent = inputValue.trim();
    if (!userContent || isStreaming) return;

    // Create session if needed
    let sid = activeSessionId;
    if (!sid) {
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "New Chat" } satisfies NewChat),
        });
        if (!res.ok) {
          setError("Failed to create chat session.");
          return;
        }
        const data = (await res.json()) as ChatSession;
        sid = data.id;
        activateSession(sid);
        setSessions((prev) => [data, ...prev]);
      } catch {
        setError("Failed to create chat session.");
        return;
      }
    }

    setInputValue("");

    // Optimistic user message
    const tempId = `temp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        role: "user",
        content: userContent,
        repoResults: null,
        createdAt: new Date().toISOString(),
      },
    ]);

    // Stream
    await streamSend(sid!, userContent, async () => {
      // Reload messages to get the persisted assistant message
      try {
        const res = await fetch(`/api/chat/${sid}`);
        if (res.ok) {
          const data = (await res.json()) as ChatWithMessages;
          if (activeSessionRef.current === sid) setMessages(shownMessages(data));
        }
      } catch {
        // Message was persisted server-side; reload will pick it up next session load
      }
      // Refresh sessions sidebar for title update
      fetchSessions();
    });
  }, [inputValue, isStreaming, activeSessionId, activateSession, streamSend]);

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
        } transition-all duration-300 overflow-hidden border-r border-border bg-secondary flex flex-col shrink-0`}
      >
        <div className="p-3 border-b border-border">
          <button
            onClick={createSession}
            className="flex items-center gap-2 w-full px-3 py-2.5 rounded-lg bg-primary/10 hover:bg-primary/20 border border-primary/30 text-primary text-sm font-medium transition-all"
            style={{
              boxShadow: "0 0 15px oklch(from var(--primary) l c h / 0.1)",
            }}
          >
            <Plus className="w-4 h-4" />
            New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          {sessions.length === 0 ? (
            <div className="px-4 py-8 text-center text-muted-foreground text-xs">
              No chat history yet.
              <br />
              Start a new conversation!
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                role="presentation"
                className={`group flex items-center gap-2 mx-2 mb-1 px-3 py-2.5 rounded-lg cursor-pointer transition-all duration-200 ${
                  activeSessionId === s.id
                    ? "bg-primary/10 border border-primary/30 text-primary"
                    : "border border-transparent text-muted-foreground hover:text-foreground hover:bg-foreground/5 hover:border-foreground/10"
                }`}
                onClick={() => editingSessionId !== s.id && loadSession(s.id)}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                {editingSessionId === s.id ? (
                  <input
                    ref={focusOnMount}
                    aria-label="Chat title"
                    value={editingTitle}
                    onChange={(e) => setEditingTitle(e.target.value)}
                    onBlur={() => submitRename(s.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") submitRename(s.id);
                      if (e.key === "Escape") setEditingSessionId(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="text-sm flex-1 min-w-0 bg-transparent border-b border-primary/50 outline-none text-foreground"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      loadSession(s.id);
                    }}
                    className="text-sm truncate flex-1 text-left cursor-pointer"
                  >
                    {s.title}
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    startRenaming(s.id, s.title);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:text-primary transition-all"
                  title="Rename chat"
                  aria-label="Rename chat"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteSession(s.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:text-destructive transition-all"
                  title="Delete chat"
                  aria-label="Delete chat"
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
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-secondary/80 backdrop-blur-sm shrink-0">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-foreground/10 rounded-md transition-colors"
            title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
            aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
          >
            {sidebarOpen ? (
              <ChevronLeft className="w-5 h-5" />
            ) : (
              <ChevronRight className="w-5 h-5" />
            )}
          </button>
          <div className="flex items-center gap-2">
            <Bot
              className="w-6 h-6 text-primary"
              style={{ filter: "drop-shadow(0 0 8px rgba(0,240,255,0.5))" }}
            />
            <h1 className="text-lg font-semibold text-foreground tracking-wide">
              AI Repo Scout
            </h1>
          </div>
          <span className="text-xs text-muted-foreground ml-2">
            Describe what you want to build
          </span>
          {messages.some((m) => m.role === "assistant" && m.repoResults && m.repoResults.length > 0) && (
            <div className="ml-auto">
              <SortDropdown value={sortPreference} onChange={setSortPreference} />
            </div>
          )}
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
              <Loader2 className="w-8 h-8 text-primary animate-spin" />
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
                    msg.repoResults.length > 0 && (
                      <div className="ml-10 mt-3 flex flex-col gap-3">
                        {sortSuggestions(msg.repoResults, sortPreference).map(
                          (suggestion, idx) => (
                            <ScoutSuggestionWrapper
                              key={`${msg.id}-repo-${idx}`}
                              suggestion={suggestion}
                              isInCollection={userRepoFullNames.has(suggestion.repo.fullName)}
                              onViewerOpen={handleCardClick}
                            />
                          )
                        )}
                      </div>
                    )}
                </div>
              ))}

              {notice && (
                <p
                  role="status"
                  className="flex items-center gap-2 px-4 py-1.5 text-xs text-muted-foreground"
                >
                  <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                  {notice}
                </p>
              )}

              {/* Live streaming message, or what arrived before an error */}
              {(isStreaming || isPartialAnswerShown) && (
                <div className="space-y-2">
                  <ChatMessageBubble
                    role="assistant"
                    content={streamedText || ""}
                    createdAt={new Date().toISOString()}
                    defaultExpanded
                  />
                  {isStreaming && approval && (
                    <ApprovalPrompt
                      key={approval.id}
                      action={approval.action}
                      onAnswer={(allow) => void answerApproval(allow)}
                    />
                  )}
                  {toolStatus && (
                    <div className="flex items-center gap-2 px-4 py-1.5 text-xs text-muted-foreground animate-pulse">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      {toolStatus}...
                    </div>
                  )}
                  {streamedRepos.length > 0 &&
                    streamedRepos.map((suggestion) => (
                      <ScoutSuggestionWrapper
                        key={suggestion.repo.fullName}
                        suggestion={suggestion}
                        isInCollection={userRepoFullNames.has(
                          suggestion.repo.fullName
                        )}
                        onViewerOpen={handleCardClick}
                      />
                    ))}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Error Banner */}
        {(streamError || error) && (
          <div className="mx-4 mb-2 px-4 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-red-400 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{streamError || error}</span>
            <button
              onClick={() => setError(null)}
              className="ml-auto text-red-400/60 hover:text-red-400"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Input Area */}
        <div className="px-4 pb-4 pt-2 border-t border-border bg-background shrink-0">
          {!webSearch && (
            <p className="max-w-4xl mx-auto mb-2 text-xs text-muted-foreground">
              Web search is off, so Scout searches GitHub only. To turn it on, set a SearXNG address in{" "}
              <Link href="/settings/instance" className="text-primary underline underline-offset-2">
                Instance settings
              </Link>
              .
            </p>
          )}
          <div className="max-w-4xl mx-auto flex gap-3">
            <div className="flex-1 relative">
              <textarea
                ref={inputRef}
                aria-label="Message to Scout"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Describe what you want to build... (e.g., 'I want to build a real-time dashboard using React and WebSockets')"
                rows={1}
                className="w-full resize-none rounded-xl bg-card border border-ring/30 text-foreground placeholder-muted-foreground/60 px-4 py-3 pr-12 text-sm focus:outline-none focus:border-primary/60 focus:shadow-[var(--glow-muted)] transition-all"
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
            {isStreaming ? (
              <button
                onClick={cancelStream}
                className={COMPOSER_BUTTON}
                title="Stop reply"
                aria-label="Stop reply"
              >
                <span className="relative block">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <Square className="absolute inset-0 m-auto w-2 h-2" fill="currentColor" />
                </span>
              </button>
            ) : (
              <button
                onClick={sendMessage}
                disabled={!inputValue.trim()}
                className={COMPOSER_BUTTON}
                style={{
                  boxShadow: inputValue.trim()
                    ? "0 0 15px rgba(0,240,255,0.15)"
                    : "none",
                }}
                title="Send message"
                aria-label="Send message"
              >
                <Send className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* GitHubViewerPane slide-in */}
      {selectedRepo && <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />}
    </div>
  );
}

/** Wrapper that shows AI recommendation context above the unified RepoCard and action buttons below */
function ScoutSuggestionWrapper({
  suggestion,
  isInCollection,
  onViewerOpen,
}: {
  suggestion: ScoutSuggestion;
  isInCollection?: boolean;
  onViewerOpen: (repo: RepoCardData) => void;
}) {
  const { repo, why, relevanceScore, relevantFeatures } = suggestion;
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [starred, setStarred] = useState(false);
  const [starCount, setStarCount] = useState(repo.stargazersCount);
  const [showCollections, setShowCollections] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loadingCollections, setLoadingCollections] = useState(false);

  const cardData = suggestionToCardData(suggestion);

  // Score color
  const scoreColor =
    relevanceScore >= 8
      ? "var(--chart-4)"
      : relevanceScore >= 5
      ? "var(--primary)"
      : "var(--chart-1)";

  async function fetchCollections() {
    if (collections.length > 0) return;
    setLoadingCollections(true);
    try {
      const res = await fetch("/api/collections");
      if (res.ok) {
        const data: CollectionWithCount[] = await res.json();
        setCollections(data);
      }
    } catch (err) {
      console.error("Failed to fetch collections:", err);
    } finally {
      setLoadingCollections(false);
    }
  }

  async function saveRepo(collectionId?: string) {
    setSaving(true);
    try {
      const res = await fetch("/api/chat/save-repo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...repo,
          collectionId,
        } satisfies SuggestedRepo),
      });
      if (res.ok) {
        setSaved(true);
        setShowCollections(false);
      }
    } catch (err) {
      console.error("Failed to save repo:", err);
    } finally {
      setSaving(false);
    }
  }

  async function handleStar() {
    const wasStarred = starred;
    const prevCount = starCount;
    setStarred(!wasStarred);
    setStarCount(wasStarred ? prevCount - 1 : prevCount + 1);
    try {
      const res = await fetch(`/api/github/star`, {
        method: wasStarred ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: repo.fullName } satisfies GitHubRepoName),
      });
      if (!res.ok) {
        setStarred(wasStarred);
        setStarCount(prevCount);
      }
    } catch {
      setStarred(wasStarred);
      setStarCount(prevCount);
    }
  }

  return (
    <div className="rounded-xl overflow-hidden border border-primary/30 hover:border-primary/60 hover:shadow-[var(--glow-muted)] transition-[border-color,box-shadow] duration-300">
      {/* Why This Repo header */}
      <div className="bg-chart-5/5 px-4 py-3 rounded-t-xl flex gap-3">
        <Sparkles
          className="w-4 h-4 text-chart-5 shrink-0 mt-0.5"
          style={{ filter: "drop-shadow(0 0 6px rgba(57,255,20,0.6))" }}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-bold text-chart-5 uppercase tracking-wider">
              Why This Repo
            </span>
            <span
              className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
              style={{
                color: scoreColor,
                backgroundColor: `${scoreColor}15`,
                border: `1px solid ${scoreColor}30`,
              }}
            >
              {relevanceScore}/10
            </span>
            {isInCollection ? (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-ring/10 text-ring border border-ring/20 font-bold uppercase tracking-wider whitespace-nowrap ml-auto">
                In Your Collection
              </span>
            ) : (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 font-bold uppercase tracking-wider whitespace-nowrap ml-auto">
                Discover on GitHub
              </span>
            )}
          </div>
          <p className="text-foreground text-xs leading-relaxed">{why}</p>
          {relevantFeatures.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {relevantFeatures.map((feature, i) => (
                <span
                  key={i}
                  className="text-[10px] px-2 py-0.5 rounded-full bg-chart-5/10 text-chart-5/80 border border-chart-5/15"
                >
                  {feature}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Unified RepoCard */}
      <DraggableRepoCard repo={cardData} source="scout" onViewerOpen={onViewerOpen} className="block group relative overflow-hidden cursor-pointer" />

      {/* Action Buttons */}
      <div role="presentation" onClick={(e) => e.stopPropagation()} className="px-4 py-2.5 border-t border-primary/10 rounded-b-xl bg-card flex items-center gap-2">
        {/* Star Button */}
        <button
          onClick={(e) => { e.stopPropagation(); handleStar(); }}
          className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${starred ? "bg-chart-4/20 text-chart-4 border-chart-4/40 shadow-[0_0_8px_rgba(240,192,0,0.3)]" : "bg-chart-4/10 text-chart-4 border-chart-4/20 hover:bg-chart-4/20"}`}
        >
          <Star className="w-3.5 h-3.5" fill={starred ? "currentColor" : "none"} />
          {starred ? "Starred" : "Star"}
        </button>

        {/* Compare Link */}
        <a
          href={`/compare?add=${encodeURIComponent(repo.fullName)}`}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-muted-foreground/10 text-muted-foreground border border-muted-foreground/20 hover:bg-muted-foreground/20 transition-colors"
        >
          <GitFork className="w-3.5 h-3.5" />
          Compare
        </a>

        {/* Add to Project */}
        <AddToProjectButton
          repoId={`github:${repo.fullName}`}
          repoFullName={repo.fullName}
          variant="icon"
        />

        {/* Save Button (pushed right) */}
        <div className="relative shrink-0 ml-auto">
          {saved ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-chart-5/10 border border-chart-5/30 text-chart-5 text-xs font-medium">
              <Check className="w-3.5 h-3.5" />
              Saved
            </div>
          ) : (
            <div className="flex items-center gap-0.5">
              <button
                onClick={(e) => { e.stopPropagation(); saveRepo(); }}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-l-lg bg-ring/10 hover:bg-ring/20 border border-ring/30 text-ring text-xs font-medium transition-all disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BookmarkPlus className="w-3.5 h-3.5" />
                )}
                Save
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowCollections(!showCollections);
                  fetchCollections();
                }}
                aria-label="Save to a collection"
                aria-expanded={showCollections}
                className="px-1.5 py-1.5 rounded-r-lg bg-ring/10 hover:bg-ring/20 border border-l-0 border-ring/30 text-ring transition-all"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Collection Dropdown */}
          {showCollections && (
            <div className="absolute right-0 top-full mt-1 w-48 py-1 rounded-lg bg-card border border-ring/30 shadow-xl z-10">
              {loadingCollections ? (
                <div className="px-3 py-2 text-xs text-muted-foreground text-center">
                  Loading...
                </div>
              ) : collections.length === 0 ? (
                <div className="px-3 py-2 text-xs text-muted-foreground text-center">
                  No collections yet
                </div>
              ) : (
                <>
                  <div className="px-3 py-1.5 text-[10px] text-muted-foreground uppercase tracking-wider font-bold">
                    Save to Collection
                  </div>
                  {collections.map((col) => (
                    <button
                      key={col.id}
                      onClick={() => saveRepo(col.id)}
                      className="w-full text-left px-3 py-1.5 text-xs text-foreground hover:bg-ring/10 transition-colors flex items-center gap-2"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: col.color }}
                      />
                      {col.name}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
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
        className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/30 flex items-center justify-center mb-6"
        style={{ boxShadow: "0 0 30px rgba(0,240,255,0.15)" }}
      >
        <Search
          className="w-8 h-8 text-primary"
          style={{ filter: "drop-shadow(0 0 8px rgba(0,240,255,0.6))" }}
        />
      </div>
      <h2 className="text-2xl font-semibold text-foreground mb-3">
        AI Repo Scout
      </h2>
      <p className="text-muted-foreground text-sm mb-8 max-w-md leading-relaxed">
        Describe what you want to build and I will search GitHub for repositories
        that provide background, examples, or starter code. I will explain
        exactly why each repo is relevant to your project.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
        {examples.map((ex, i) => (
          <button
            key={i}
            onClick={() => onExampleClick(ex.text)}
            className="text-left px-4 py-3 rounded-xl bg-card border border-ring/20 text-foreground text-sm hover:border-primary/40 hover:bg-card/80 hover:shadow-[var(--glow-muted)] transition-all group"
          >
            <span className="mr-2">{ex.icon}</span>
            <span className="text-muted-foreground group-hover:text-foreground transition-colors">
              {ex.text}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
