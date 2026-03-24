"use client";

import { Sidebar } from "./sidebar";
import { AIStatusIndicator } from "./ai-status-indicator";
import { SearchBar } from "./search-bar";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { SidebarProvider, SidebarTrigger, SidebarInset } from "@/components/ui/sidebar";
import { ToastProvider } from "@/components/ui/toast";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <Sidebar />
      <SidebarInset>
        {/* Top bar */}
        <div className="sticky top-0 z-30 flex items-center justify-between gap-4 px-6 lg:px-8 py-2 bg-background/80 backdrop-blur-sm border-b border-border/50">
          <div className="flex items-center gap-2">
            <SidebarTrigger className="md:hidden" />
            <SearchBar />
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell />
            <AIStatusIndicator />
          </div>
        </div>
        <ToastProvider>
          <div className="p-6 lg:p-8">{children}</div>
        </ToastProvider>
      </SidebarInset>
    </SidebarProvider>
  );
}
