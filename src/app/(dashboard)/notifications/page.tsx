"use client";
import { useState } from "react";
import { Bell, Loader2, RefreshCw } from "lucide-react";
import { NotificationItem } from "@/components/notifications/notification-item";
import {
  useNotifications,
  useMarkAsRead,
  useMarkAllRead,
} from "@/hooks/use-notifications";
import { useQueryClient } from "@tanstack/react-query";
import type { NotificationPriority } from "@/lib/notification-priority";

export default function NotificationsPage() {
  const [showAll, setShowAll] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<
    NotificationPriority | "all"
  >("all");
  const [page, setPage] = useState(1);

  const { data, isLoading, isFetching } = useNotifications({
    all: showAll,
    page,
    perPage: 30,
  });
  const markAsRead = useMarkAsRead();
  const markAllRead = useMarkAllRead();
  const queryClient = useQueryClient();

  const allItems = data?.items ?? [];
  const hasMore = data?.hasMore ?? false;

  const items =
    priorityFilter === "all"
      ? allItems
      : allItems.filter(
          (item: { priority: NotificationPriority }) =>
            item.priority === priorityFilter
        );

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
    queryClient.invalidateQueries({
      queryKey: ["notifications-unread-count"],
    });
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-[#e0e0ff]">Notifications</h1>
        <div className="flex items-center gap-3">
          <button
            onClick={() => markAllRead.mutate(undefined)}
            disabled={markAllRead.isPending || items.length === 0}
            className="text-xs px-3 py-1.5 rounded-lg bg-[#16162a] border border-[#2a2a3a] text-[#8888aa] hover:text-[#e0e0ff] disabled:opacity-50 transition-colors"
          >
            Mark all read
          </button>
          <button
            onClick={handleRefresh}
            disabled={isFetching}
            className="text-xs px-2.5 py-1.5 rounded-lg bg-[#16162a] border border-[#2a2a3a] text-[#00f0ff] hover:bg-[#00f0ff]/10 disabled:opacity-50 transition-colors"
          >
            {isFetching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 mb-4">
        <div className="flex items-center bg-[#16162a] border border-[#2a2a3a] rounded-lg p-0.5">
          <button
            onClick={() => {
              setShowAll(false);
              setPage(1);
            }}
            className={`px-3 py-1 text-xs rounded-md transition-all ${
              !showAll
                ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
                : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
            }`}
          >
            Unread
          </button>
          <button
            onClick={() => {
              setShowAll(true);
              setPage(1);
            }}
            className={`px-3 py-1 text-xs rounded-md transition-all ${
              showAll
                ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
                : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
            }`}
          >
            All
          </button>
        </div>

        <div className="flex items-center gap-1 ml-2">
          {(
            [
              { key: "all", label: "All priorities" },
              { key: "urgent", label: "Urgent" },
              { key: "high", label: "High" },
              { key: "normal", label: "Normal" },
              { key: "low", label: "Low" },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setPriorityFilter(key)}
              className={`px-2.5 py-1 text-xs rounded-md transition-all ${
                priorityFilter === key
                  ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
                  : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Notification list */}
      <div className="bg-[#16162a] border border-[#2a2a3a] rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-5 h-5 text-[#00f0ff] animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12">
            <Bell className="w-8 h-8 text-[#8888aa]/30 mb-3" />
            <p className="text-sm text-[#8888aa]">
              {showAll ? "No notifications" : "All caught up"}
            </p>
          </div>
        ) : (
          <>
            {items.map(
              (item: {
                id: string;
                reason: string;
                subject: { title: string; type: string; url: string };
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
              }) => (
                <div
                  key={item.id}
                  className="border-b border-[#2a2a3a] last:border-b-0"
                >
                  <NotificationItem
                    {...item}
                    onMarkAsRead={(id) => markAsRead.mutate(id)}
                  />
                </div>
              )
            )}
          </>
        )}
      </div>

      {hasMore && (
        <div className="mt-4">
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={isFetching}
            className="w-full py-2 text-xs font-medium text-[#00f0ff] bg-[#00f0ff]/5 border border-[#00f0ff]/20 rounded-lg hover:bg-[#00f0ff]/10 transition-all disabled:opacity-50"
          >
            {isFetching ? "Loading..." : "Load more"}
          </button>
        </div>
      )}
    </div>
  );
}
