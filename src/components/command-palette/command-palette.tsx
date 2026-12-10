"use client";
import { Command } from "cmdk";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "@/shell/navigation";
import { useState } from "react";
import { Search, ChevronRight, Folder, FileCode } from "lucide-react";
import { useDashboardStore } from "@/stores/dashboard-store";

interface CommandPaletteProps { open: boolean; onOpenChange: (open: boolean) => void; }

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  return (
    <Command.Dialog open={open} onOpenChange={onOpenChange} label="Command Palette" className="fixed inset-0 z-50">
      <PaletteContent onClose={() => onOpenChange(false)} />
    </Command.Dialog>
  );
}

/** Mounted only while the palette is open, so every opening starts with an empty query. */
function PaletteContent({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const recentItems = useDashboardStore((s) => s.recentItems);

  function navigate(href: string) { router.push(href); onClose(); }

  return (
    <>
      <VisuallyHidden><Dialog.Title>Command Palette</Dialog.Title></VisuallyHidden>
      <VisuallyHidden><Dialog.Description>Search, navigate, or run commands</Dialog.Description></VisuallyHidden>
      <div role="presentation" className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="fixed top-[15%] left-1/2 -translate-x-1/2 w-full max-w-xl z-50">
        <div className="bg-card border border-border rounded-xl shadow-2xl shadow-primary/5 overflow-hidden">
          <div className="flex items-center gap-3 px-4 border-b border-border">
            <Search size={18} className="text-muted-foreground" />
            <Command.Input value={query} onValueChange={setQuery}
              placeholder="Search or type a command..."
              className="w-full py-4 bg-transparent text-foreground placeholder-muted-foreground/60 outline-none text-sm" />
            <kbd className="text-xs text-muted-foreground/60 bg-background px-1.5 py-0.5 rounded border border-border">ESC</kbd>
          </div>
          <Command.List className="max-h-80 overflow-auto p-2">
            <Command.Empty className="py-6 text-center text-sm text-muted-foreground/60">No results found.</Command.Empty>
            {!query && recentItems.length > 0 && (
              <Command.Group heading="Recent" className="text-xs text-muted-foreground/60 px-2 py-1.5">
                {recentItems.slice(0, 5).map((item) => (
                  <Command.Item key={item.href} value={item.label} onSelect={() => navigate(item.href)}
                    className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-foreground cursor-pointer data-[selected=true]:bg-accent">
                    {item.type === "repo" ? <Folder size={16} className="text-primary" /> : <FileCode size={16} className="text-ring" />}
                    {item.label}
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            <Command.Group heading="Navigation" className="text-xs text-muted-foreground/60 px-2 py-1.5">
              {[
                { label: "Dashboard", href: "/" }, { label: "Trending", href: "/trending" },
                { label: "Scout", href: "/scout" }, { label: "Collections", href: "/collections" },
                { label: "Projects", href: "/projects" }, { label: "Tags", href: "/tags" },
                { label: "Settings", href: "/settings" },
              ].map((item) => (
                <Command.Item key={item.href} value={item.label} onSelect={() => navigate(item.href)}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-foreground cursor-pointer data-[selected=true]:bg-accent">
                  <ChevronRight size={14} className="text-muted-foreground" />{item.label}
                </Command.Item>
              ))}
            </Command.Group>
            {query && (
              <Command.Group heading="Search" className="text-xs text-muted-foreground/60 px-2 py-1.5">
                <Command.Item value={`search-${query}`} onSelect={() => navigate(`/search?q=${encodeURIComponent(query)}`)}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-foreground cursor-pointer data-[selected=true]:bg-accent">
                  <Search size={14} className="text-primary" />Search for &ldquo;{query}&rdquo;
                </Command.Item>
              </Command.Group>
            )}
          </Command.List>
          <div className="flex items-center gap-4 px-4 py-2 border-t border-border text-xs text-muted-foreground/60">
            <span><kbd className="px-1 bg-background rounded">#</kbd> Issues</span>
            <span><kbd className="px-1 bg-background rounded">@</kbd> Users</span>
            <span><kbd className="px-1 bg-background rounded">/</kbd> Files</span>
            <span><kbd className="px-1 bg-background rounded">&gt;</kbd> Commands</span>
          </div>
        </div>
      </div>
    </>
  );
}
