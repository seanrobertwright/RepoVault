"use client";
import { useState, useRef, useEffect } from "react";
import { Bell } from "lucide-react";
import { useUnreadCount } from "@/hooks/use-notifications";
import { NotificationDropdown } from "./notification-dropdown";
import { useQueryClient } from "@tanstack/react-query";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data } = useUnreadCount();
  const queryClient = useQueryClient();
  const count = data?.count ?? 0;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  const handleRefresh = () => {
    queryClient.invalidateQueries({
      queryKey: ["notifications-unread-count"],
    });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-colors ${
          count > 0
            ? "bg-primary/10 border border-primary/20 text-primary hover:bg-primary/20"
            : "bg-gray-800/50 border border-gray-700/50 text-muted-foreground hover:text-foreground"
        }`}
        title={count > 0 ? `${count} unread notifications` : "No unread notifications"}
      >
        <Bell className="w-3.5 h-3.5" />
        {count > 0 && (
          <span className="px-1.5 py-0.5 bg-primary text-primary-foreground text-[10px] font-bold rounded-full min-w-[18px] text-center">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <NotificationDropdown
          onRefresh={handleRefresh}
        />
      )}
    </div>
  );
}
