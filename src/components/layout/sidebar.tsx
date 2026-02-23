"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FolderOpen,
  Tags,
  BookMarked,
  PanelLeftClose,
  PanelLeftOpen,
  Database,
} from "lucide-react";

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/collections", label: "Collections", icon: FolderOpen },
  { href: "/tags", label: "Tags", icon: Tags },
  { href: "/repos", label: "All Repos", icon: BookMarked },
];

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  return (
    <aside
      className={`flex flex-col h-screen sticky top-0 bg-[#12121f] border-r border-[#ff2d95]/20 transition-all duration-300 ${
        collapsed ? "w-16" : "w-60"
      }`}
    >
      {/* Logo / Title */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-[#ff2d95]/20">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#ff2d95]/10 border border-[#ff2d95]/30 shrink-0">
          <Database className="w-4 h-4 text-[#ff2d95]" />
        </div>
        {!collapsed && (
          <h1
            className="text-lg font-bold tracking-wider text-[#ff2d95] whitespace-nowrap"
            style={{ textShadow: "0 0 12px rgba(255, 45, 149, 0.6)" }}
          >
            RepoVault
          </h1>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 flex flex-col gap-1 px-2 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 group ${
                isActive
                  ? "bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] shadow-[0_0_12px_rgba(0,240,255,0.15)]"
                  : "border border-transparent text-[#8888aa] hover:text-[#e0e0ff] hover:bg-[#e0e0ff]/5 hover:border-[#e0e0ff]/10"
              }`}
              title={collapsed ? item.label : undefined}
            >
              <Icon
                className={`w-5 h-5 shrink-0 ${
                  isActive
                    ? "text-[#00f0ff] drop-shadow-[0_0_6px_rgba(0,240,255,0.5)]"
                    : "text-[#8888aa] group-hover:text-[#e0e0ff]"
                }`}
              />
              {!collapsed && (
                <span className="text-sm font-medium whitespace-nowrap">
                  {item.label}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Collapse Toggle */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="flex items-center justify-center gap-2 px-3 py-3 mx-2 mb-4 rounded-lg border border-[#ff2d95]/20 text-[#8888aa] hover:text-[#e0e0ff] hover:bg-[#e0e0ff]/5 hover:border-[#ff2d95]/40 transition-all duration-200"
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? (
          <PanelLeftOpen className="w-5 h-5 shrink-0" />
        ) : (
          <>
            <PanelLeftClose className="w-5 h-5 shrink-0" />
            <span className="text-xs font-medium">Collapse</span>
          </>
        )}
      </button>
    </aside>
  );
}
