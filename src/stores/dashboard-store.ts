import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SortOption } from "@/lib/sort-repos";

interface RecentItem {
  type: "repo" | "page";
  label: string;
  href: string;
  visitedAt: number;
}

interface DashboardState {
  recentItems: RecentItem[];
  addRecentItem: (item: Omit<RecentItem, "visitedAt">) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  sortPreference: SortOption;
  setSortPreference: (sort: SortOption) => void;
  isSyncing: boolean;
  setIsSyncing: (syncing: boolean) => void;
  syncMessage: string;
  setSyncMessage: (message: string) => void;
  lastSyncedAt: string | null;
  setLastSyncedAt: (date: string | null) => void;
}

const MAX_RECENT = 20;

export const useDashboardStore = create<DashboardState>()(
  persist(
    (set) => ({
      recentItems: [],
      addRecentItem: (item) =>
        set((state) => {
          const filtered = state.recentItems.filter(
            (r) => r.href !== item.href
          );
          return {
            recentItems: [
              { ...item, visitedAt: Date.now() },
              ...filtered,
            ].slice(0, MAX_RECENT),
          };
        }),
      sidebarCollapsed: false,
      setSidebarCollapsed: (collapsed) =>
        set({ sidebarCollapsed: collapsed }),
      sortPreference: "name-asc",
      setSortPreference: (sort) => set({ sortPreference: sort }),
      isSyncing: false,
      setIsSyncing: (syncing) => set({ isSyncing: syncing }),
      syncMessage: "",
      setSyncMessage: (message) => set({ syncMessage: message }),
      lastSyncedAt: null,
      setLastSyncedAt: (date) => set({ lastSyncedAt: date }),
    }),
    {
      name: "repovault-dashboard",
      partialize: (state) => ({
        recentItems: state.recentItems,
        sidebarCollapsed: state.sidebarCollapsed,
        sortPreference: state.sortPreference,
        lastSyncedAt: state.lastSyncedAt,
      }),
    }
  )
);
