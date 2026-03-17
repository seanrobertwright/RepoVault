"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useSession, signIn, signOut } from "next-auth/react";
import {
  LayoutDashboard,
  FolderOpen,
  FolderKanban,
  Tags,
  BookMarked,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  LogIn,
  Sparkles,
  Settings,
  Bot,
  GitCompareArrows,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

// Nav items before the Projects section
const navItemsBefore = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/scout", label: "AI Scout", icon: Bot },
  { href: "/trending", label: "Trending Repos", icon: Sparkles },
  { href: "/collections", label: "Collections", icon: FolderOpen },
  { href: "/tags", label: "Tags", icon: Tags },
];

// Nav items after the Projects section
const navItemsAfter = [
  { href: "/compare", label: "Compare", icon: GitCompareArrows },
  { href: "/repos", label: "All Repos", icon: BookMarked },
  { href: "/settings", label: "Settings", icon: Settings },
];

interface SidebarProject {
  id: string;
  name: string;
  repoCount: number;
}

function NavLink({
  item,
  pathname,
  collapsed,
}: {
  item: { href: string; label: string; icon: any };
  pathname: string;
  collapsed: boolean;
}) {
  const Icon = item.icon;
  const isActive =
    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

  return (
    <Link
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
}

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [projectsExpanded, setProjectsExpanded] = useState(false);
  const [projects, setProjects] = useState<SidebarProject[]>([]);
  const pathname = usePathname();
  const { data: session } = useSession();

  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/projects");
      if (res.ok) {
        const data = await res.json();
        setProjects(
          data.map((p: any) => ({
            id: p.id,
            name: p.name,
            repoCount: p.repoCount ?? p._count?.projectRepos ?? 0,
          }))
        );
      }
    } catch {
      // Silently fail for sidebar
    }
  }, []);

  useEffect(() => {
    if (session?.user) {
      fetchProjects();
    }
  }, [session, fetchProjects]);

  // Refresh on window focus
  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === "visible" && session?.user) {
        fetchProjects();
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [session, fetchProjects]);

  const isProjectsActive = pathname.startsWith("/projects");

  return (
    <aside
      className={`flex flex-col h-screen sticky top-0 bg-[#12121f] border-r border-[#ff2d95]/20 transition-all duration-300 ${
        collapsed ? "w-16" : "w-60"
      }`}
    >
      {/* Logo / Title */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-[#ff2d95]/20">
        <div className="relative flex items-center justify-center w-8 h-8 rounded-lg overflow-hidden border border-[#ff2d95]/30 shrink-0 shadow-[0_0_8px_rgba(255,45,149,0.3)] bg-[#12121f]">
          <Image
            src="/logo.svg"
            alt="RepoVault Logo"
            fill
            className="object-cover opacity-90"
            sizes="32px"
            priority
          />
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
      <nav className="flex-1 flex flex-col gap-1 px-2 py-4 overflow-y-auto">
        {/* Items before Projects */}
        {navItemsBefore.map((item) => (
          <NavLink
            key={item.href}
            item={item}
            pathname={pathname}
            collapsed={collapsed}
          />
        ))}

        {/* Projects section */}
        <div>
          {/* Projects nav link */}
          <div className="flex items-center">
            <Link
              href="/projects"
              className={`flex-1 flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 group ${
                isProjectsActive
                  ? "bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] shadow-[0_0_12px_rgba(0,240,255,0.15)]"
                  : "border border-transparent text-[#8888aa] hover:text-[#e0e0ff] hover:bg-[#e0e0ff]/5 hover:border-[#e0e0ff]/10"
              }`}
              title={collapsed ? "Projects" : undefined}
            >
              <FolderKanban
                className={`w-5 h-5 shrink-0 ${
                  isProjectsActive
                    ? "text-[#00f0ff] drop-shadow-[0_0_6px_rgba(0,240,255,0.5)]"
                    : "text-[#8888aa] group-hover:text-[#e0e0ff]"
                }`}
              />
              {!collapsed && (
                <>
                  <span className="text-sm font-medium whitespace-nowrap flex-1">
                    Projects
                  </span>
                  {projects.length > 0 && (
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setProjectsExpanded(!projectsExpanded);
                      }}
                      className="p-0.5 rounded hover:bg-[#e0e0ff]/10 transition-colors"
                    >
                      {projectsExpanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </>
              )}
            </Link>
          </div>

          {/* Expandable project list */}
          {!collapsed && projectsExpanded && projects.length > 0 && (
            <div className="ml-4 mt-0.5 flex flex-col gap-0.5">
              {projects.slice(0, 10).map((project) => {
                const isProjectActive =
                  pathname === `/projects/${project.id}`;
                return (
                  <Link
                    key={project.id}
                    href={`/projects/${project.id}`}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs transition-all duration-200 ${
                      isProjectActive
                        ? "text-[#00f0ff] bg-[#00f0ff]/10"
                        : "text-[#8888aa] hover:text-[#e0e0ff] hover:bg-[#e0e0ff]/5"
                    }`}
                  >
                    <span className="truncate flex-1">{project.name}</span>
                    <span className="text-[#8888aa]/60 shrink-0">
                      ({project.repoCount})
                    </span>
                  </Link>
                );
              })}
              {projects.length > 10 && (
                <Link
                  href="/projects"
                  className="px-3 py-1.5 text-xs text-[#b44dff] hover:text-[#b44dff]/80 transition-colors"
                >
                  View all
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Items after Projects */}
        {navItemsAfter.map((item) => (
          <NavLink
            key={item.href}
            item={item}
            pathname={pathname}
            collapsed={collapsed}
          />
        ))}
      </nav>

      {/* User Session / Login Button */}
      <div className="px-2 py-3 border-t border-[#ff2d95]/20">
        {session?.user ? (
          <div
            className={`flex items-center ${
              collapsed ? "justify-center" : "gap-3 px-3"
            } py-2`}
          >
            {session.user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={session.user.image}
                alt={session.user.name || "User"}
                className="w-8 h-8 rounded-full border border-[#00f0ff]/30 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#00f0ff]/20 border border-[#00f0ff]/30 shrink-0 flex items-center justify-center text-[#00f0ff] font-bold text-xs">
                {session.user.name?.charAt(0) || "U"}
              </div>
            )}

            {!collapsed && (
              <div className="flex-1 min-w-0 flex items-center justify-between">
                <div className="flex flex-col truncate">
                  <span className="text-sm font-medium text-[#e0e0ff] truncate">
                    {session.user.name}
                  </span>
                  <span className="text-xs text-[#8888aa] truncate">
                    GitHub
                  </span>
                </div>
                <button
                  onClick={() => signOut()}
                  className="p-1.5 text-[#8888aa] hover:text-[#ff2d95] hover:bg-[#ff2d95]/10 rounded-md transition-colors"
                  title="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            onClick={() => signIn("github")}
            className={`flex items-center gap-3 w-full px-3 py-2.5 rounded-lg border border-[#00f0ff]/20 text-[#00f0ff] hover:bg-[#00f0ff]/10 hover:border-[#00f0ff]/40 transition-all duration-200 ${
              collapsed ? "justify-center" : ""
            }`}
            title="Sign in with GitHub"
          >
            <LogIn className="w-5 h-5 shrink-0" />
            {!collapsed && (
              <span className="text-sm font-medium">Login</span>
            )}
          </button>
        )}
      </div>

      {/* Collapse Toggle */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="flex items-center justify-center gap-2 px-3 py-3 mx-2 mb-4 mt-2 rounded-lg border border-[#ff2d95]/20 text-[#8888aa] hover:text-[#e0e0ff] hover:bg-[#e0e0ff]/5 hover:border-[#ff2d95]/40 transition-all duration-200"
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
