"use client";

import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { Sidebar } from "./sidebar";
import { HelpModal } from "./help-modal";
import { AIStatusIndicator } from "./ai-status-indicator";
import { SearchBar } from "./search-bar";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { SidebarProvider, SidebarTrigger, SidebarInset } from "@/components/ui/sidebar";
import { ToastProvider } from "@/components/ui/toast";
import { DragDropProvider } from "@/components/dnd/drag-drop-provider";
import { GitHubReauthBanner } from "./github-reauth-banner";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <ToastProvider>
      <SidebarProvider>
        <DragDropProvider>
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
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger
                      onClick={() => setHelpOpen(true)}
                      className="p-1.5 rounded-md text-muted-foreground hover:text-foreground transition-all duration-300 hover:shadow-[var(--glow-muted)]"
                    >
                      <CircleHelp className="size-5" />
                    </TooltipTrigger>
                    <TooltipContent>Help &amp; Docs</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
            </div>
            <GitHubReauthBanner />
            <div className="p-6 lg:p-8">{children}</div>
            <HelpModal open={helpOpen} onOpenChange={setHelpOpen} />
          </SidebarInset>
        </DragDropProvider>
      </SidebarProvider>
    </ToastProvider>
  );
}
