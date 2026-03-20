import { create } from "zustand";
import { persist } from "zustand/middleware";

interface ViewerState {
  sidebarWidth: number;
  setSidebarWidth: (width: number) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  showBlame: boolean;
  setShowBlame: (show: boolean) => void;
}

export const useViewerStore = create<ViewerState>()(
  persist(
    (set) => ({
      sidebarWidth: 250,
      setSidebarWidth: (width) => set({ sidebarWidth: width }),
      activeTab: "code",
      setActiveTab: (tab) => set({ activeTab: tab }),
      showBlame: false,
      setShowBlame: (show) => set({ showBlame: show }),
    }),
    {
      name: "repovault-viewer",
    }
  )
);
