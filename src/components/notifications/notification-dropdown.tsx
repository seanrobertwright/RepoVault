"use client";
import Link from "next/link";
import { Bell, RefreshCw, Loader2 } from "lucide-react";
import { NotificationItem } from "./notification-item";
import { useNotifications, useMarkAsRead, useMarkAllRead } from "@/hooks/use-notifications";

interface NotificationDropdownProps {
  onRefresh: () => void;
  isRefreshing?: boolean;
}

export function NotificationDropdown({
  onRefresh,
  isRefreshing = false,
}: NotificationDropdownProps) {
  const { data, isLoading } = useNotifications({ all: false, perPage: 15 });
  const markAsRead = useMarkAsRead();
  const markAllRead = useMarkAllRead();

  const items = data?.items ?? [];

  const grouped = items.reduce(
    (acc: Record<string, typeof items>, item: (typeof items)[0]) => {
      const repo = item.repository.full_name;
      if (!acc[repo]) acc[repo] = [];
      acc[repo].push(item);
      return acc;
    },
    {} as Record<string, typeof items>
  );

  return (
    <div className="absolute right-0 top-full mt-2 w-[400px] bg-[#12121f] border border-[#2a2a3a] rounded-xl shadow-lg shadow-black/50 overflow-hidden z-50">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2a3a]">
        <span className="text-sm font-semibold text-[#e0e0ff]">
          Notifications
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => markAllRead.mutate(undefined)}
            disabled={markAllRead.isPending || items.length === 0}
            className="text-[11px] text-[#8888aa] hover:text-[#e0e0ff] disabled:opacity-50"
          >
            Mark all read
          </button>
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="text-[#00f0ff] hover:text-[#00f0ff]/80 disabled:opacity-50"
          >
            {isRefreshing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      <div className="max-h-[400px] overflow-y-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-5 h-5 text-[#00f0ff] animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10">
            <Bell className="w-6 h-6 text-[#8888aa]/30 mb-2" />
            <p className="text-sm text-[#8888aa]">All caught up</p>
          </div>
        ) : (
          Object.entries(grouped).map(([repo, repoItems]) => (
            <div key={repo}>
              <div className="px-4 py-1.5 text-[11px] text-[#8888aa] uppercase tracking-wider bg-[#16162a]/50">
                {repo}
              </div>
              {repoItems.map((item: (typeof items)[0]) => (
                <NotificationItem
                  key={item.id}
                  {...item}
                  onMarkAsRead={(id) => markAsRead.mutate(id)}
                  compact
                />
              ))}
            </div>
          ))
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-[#2a2a3a] text-center">
        <Link
          href="/notifications"
          className="text-xs text-[#00f0ff] hover:text-[#00f0ff]/80"
        >
          View all notifications
        </Link>
      </div>
    </div>
  );
}
