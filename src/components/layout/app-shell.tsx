"use client";

import { Sidebar } from "./sidebar";
import { AIStatusIndicator } from "./ai-status-indicator";
import { SearchBar } from "./search-bar";
import { NotificationBell } from "@/components/notifications/notification-bell";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-[#0a0a14] relative">
      <Sidebar />
      <main className="flex-1 overflow-auto relative">
        {/* Top bar */}
        <div className="sticky top-0 z-30 flex items-center justify-between gap-4 px-6 lg:px-8 py-2 bg-[#0a0a14]/80 backdrop-blur-sm border-b border-gray-800/50">
          <SearchBar />
          <div className="flex items-center gap-3">
            <NotificationBell />
            <AIStatusIndicator />
          </div>
        </div>
        <div className="p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}
