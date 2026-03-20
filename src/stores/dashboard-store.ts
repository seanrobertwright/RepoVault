import { create } from "zustand";
import { persist } from "zustand/middleware";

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
    }),
    {
      name: "repovault-dashboard",
    }
  )
);
