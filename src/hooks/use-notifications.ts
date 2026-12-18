"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  NotificationList,
  ReadAll,
  Success,
  ThreadRead,
  UnreadCount,
} from "@/generated/api-types";

export function useUnreadCount() {
  return useQuery({
    queryKey: ["notifications-unread-count"],
    queryFn: async () => {
      const res = await fetch("/api/github/notifications/unread-count");
      if (!res.ok) throw new Error("Failed to fetch unread count");
      return res.json() as Promise<UnreadCount>;
    },
    refetchInterval: 60 * 1000,
    staleTime: 30 * 1000,
  });
}

interface NotificationFilters {
  all?: boolean;
  participating?: boolean;
  page?: number;
  perPage?: number;
}

export function useNotifications(filters: NotificationFilters = {}) {
  const { all = false, participating = false, page = 1, perPage = 30 } = filters;

  return useQuery({
    queryKey: ["notifications", all, participating, page, perPage],
    queryFn: async () => {
      const params = new URLSearchParams({
        all: String(all),
        participating: String(participating),
        page: String(page),
        per_page: String(perPage),
      });
      const res = await fetch(`/api/github/notifications?${params}`);
      if (!res.ok) throw new Error("Failed to fetch notifications");
      return res.json() as Promise<NotificationList>;
    },
    staleTime: 30 * 1000,
  });
}

export function useMarkAsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (threadId: string) => {
      const res = await fetch(
        `/api/github/notifications/${threadId}/read`,
        { method: "PATCH" }
      );
      if (!res.ok) throw new Error("Failed to mark as read");
      return res.json() as Promise<ThreadRead>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
      queryClient.invalidateQueries({
        queryKey: ["notifications"],
      });
    },
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (repo?: string) => {
      const res = await fetch("/api/github/notifications/read-all", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify((repo ? { repo } : {}) satisfies ReadAll),
      });
      if (!res.ok) throw new Error("Failed to mark all as read");
      return res.json() as Promise<Success>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
      queryClient.invalidateQueries({
        queryKey: ["notifications"],
      });
    },
  });
}
