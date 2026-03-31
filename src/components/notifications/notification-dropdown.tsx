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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const grouped: Record<string, any[]> = {};
  for (const item of items) {
    const repo = (item as any).repository.full_name;
    if (!grouped[repo]) grouped[repo] = [];
    grouped[repo].push(item);
  }

  return (
    <div className="absolute right-0 top-full mt-2 w-[400px] bg-secondary border border-border rounded-xl shadow-lg shadow-black/50 overflow-hidden z-50">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <span className="text-sm font-semibold text-foreground">
          Notifications
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => markAllRead.mutate(undefined)}
            disabled={markAllRead.isPending || items.length === 0}
            className="text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            Mark all read
          </button>
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="text-primary hover:text-primary/80 disabled:opacity-50"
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
            <Loader2 className="w-5 h-5 text-primary animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10">
            <Bell className="w-6 h-6 text-muted-foreground/30 mb-2" />
            <p className="text-sm text-muted-foreground">All caught up</p>
          </div>
        ) : (
          Object.entries(grouped).map(([repo, repoItems]) => (
            <div key={repo}>
              <div className="px-4 py-1.5 text-[11px] text-muted-foreground uppercase tracking-wider bg-card/50">
                {repo}
              </div>
              {repoItems.map((item: any) => (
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

      <div className="px-4 py-2.5 border-t border-border text-center">
        <Link
          href="/notifications"
          className="text-xs text-primary hover:text-primary/80"
        >
          View all notifications
        </Link>
      </div>
    </div>
  );
}
