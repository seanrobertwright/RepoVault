"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signIn, signOut } from "next-auth/react";
import {
  LayoutDashboard,
  FolderOpen,
  FolderKanban,
  Tags,
  BookMarked,
  LogOut,
  LogIn,
  Sparkles,
  Settings,
  Bot,
  Shield,
  GitCompareArrows,
  ChevronDown,
  ChevronRight,
  GripVertical,
  ChevronsUpDown,
  Users,
} from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  arrayMove,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { Dropdown } from "@/components/ui/dropdown";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { GlowSelector } from "@/components/layout/glow-selector";
import { DroppableSidebarItem } from "@/components/dnd/droppable-sidebar-item";
import { useAutoExpand } from "@/components/dnd/use-auto-expand";
import { DROPPABLE_IDS } from "@/components/dnd/types";
import { useDragDropContext } from "@/components/dnd/drag-drop-provider";

// Nav items before the Projects section
const navItemsBefore = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/scout", label: "AI Scout", icon: Bot },
  { href: "/trending", label: "Trending Repos", icon: Sparkles },
  { href: "/tags", label: "Tags", icon: Tags },
  { href: "/user-vault", label: "User Vault", icon: Users },
];

// Nav items after the Projects section
const navItemsAfter = [
  { href: "/security", label: "Security", icon: Shield },
  { href: "/compare", label: "Compare", icon: GitCompareArrows },
  { href: "/repos", label: "All Repos", icon: BookMarked },
  { href: "/settings", label: "Settings", icon: Settings },
];

interface SidebarProject {
  id: string;
  name: string;
  repoCount: number;
  sortOrder?: number;
}

interface SidebarCollection {
  id: string;
  name: string;
  repoCount: number;
  sortOrder?: number;
}

function SortableCollectionItem({
  collection,
  pathname,
}: {
  collection: SidebarCollection;
  pathname: string;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: collection.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : undefined,
  };

  const isCollectionActive = pathname === `/collections/${collection.id}`;

  return (
    <SidebarMenuSubItem ref={setNodeRef} style={style}>
      <div className="group/collection flex items-center">
        <button
          {...attributes}
          {...listeners}
          className="p-0.5 opacity-0 group-hover/collection:opacity-100 transition-opacity cursor-grab active:cursor-grabbing shrink-0"
          title="Drag to reorder"
        >
          <GripVertical className="size-3 text-muted-foreground/60" />
        </button>
        <SidebarMenuSubButton asChild isActive={isCollectionActive} size="sm">
          <Link href={`/collections/${collection.id}`}>
            <span className="truncate flex-1">{collection.name}</span>
            <span className="text-muted-foreground/60 text-xs shrink-0">
              ({collection.repoCount})
            </span>
          </Link>
        </SidebarMenuSubButton>
      </div>
    </SidebarMenuSubItem>
  );
}

function SortableProjectItem({
  project,
  pathname,
}: {
  project: SidebarProject;
  pathname: string;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: project.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : undefined,
  };

  const isProjectActive = pathname === `/projects/${project.id}`;

  return (
    <SidebarMenuSubItem ref={setNodeRef} style={style}>
      <div className="group/project flex items-center">
        <button
          {...attributes}
          {...listeners}
          className="p-0.5 opacity-0 group-hover/project:opacity-100 transition-opacity cursor-grab active:cursor-grabbing shrink-0"
          title="Drag to reorder"
        >
          <GripVertical className="size-3 text-muted-foreground/60" />
        </button>
        <SidebarMenuSubButton asChild isActive={isProjectActive} size="sm">
          <Link href={`/projects/${project.id}`}>
            <span className="truncate flex-1">{project.name}</span>
            <span className="text-muted-foreground/60 text-xs shrink-0">
              ({project.repoCount})
            </span>
          </Link>
        </SidebarMenuSubButton>
      </div>
    </SidebarMenuSubItem>
  );
}

export function Sidebar() {
  const [projectsExpanded, setProjectsExpanded] = useState(false);
  const [projects, setProjects] = useState<SidebarProject[]>([]);
  const [collectionsExpanded, setCollectionsExpanded] = useState(false);
  const [collections, setCollections] = useState<SidebarCollection[]>([]);
  const pathname = usePathname();
  const { data: session } = useSession();
  const { state } = useSidebar();
  const isCollapsed = state === "collapsed";
  const collectionsAutoExpand = useAutoExpand(collectionsExpanded);
  const projectsAutoExpand = useAutoExpand(projectsExpanded);
  const { isDraggingRepo } = useDragDropContext();

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/projects");
      if (res.ok) {
        const data = await res.json();
        setProjects(
          data.map((p: any, i: number) => ({
            id: p.id,
            name: p.name,
            repoCount: p.repoCount ?? p._count?.projectRepos ?? 0,
            sortOrder: p.sortOrder ?? i,
          }))
        );
      }
    } catch {
      // Silently fail for sidebar
    }
  }, []);

  const fetchCollections = useCallback(async () => {
    try {
      const res = await fetch("/api/collections");
      if (res.ok) {
        const data = await res.json();
        setCollections(
          data.map((c: any, i: number) => ({
            id: c.id,
            name: c.name,
            repoCount: c.repoCount ?? c._count?.repoCollections ?? 0,
            sortOrder: c.sortOrder ?? i,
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
      fetchCollections();
    }
  }, [session, fetchProjects, fetchCollections]);

  // Refresh on window focus or when projects/collections change via custom event
  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === "visible" && session?.user) {
        fetchProjects();
        fetchCollections();
      }
    }
    function handleProjectsChanged() {
      fetchProjects();
    }
    function handleCollectionsChanged() {
      fetchCollections();
    }
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("projects-changed", handleProjectsChanged);
    window.addEventListener("collections-changed", handleCollectionsChanged);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("projects-changed", handleProjectsChanged);
      window.removeEventListener("collections-changed", handleCollectionsChanged);
    };
  }, [session, fetchProjects, fetchCollections]);

  const handleProjectDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const oldIndex = projects.findIndex((p) => p.id === active.id);
      const newIndex = projects.findIndex((p) => p.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;

      const reordered = arrayMove(projects, oldIndex, newIndex);
      setProjects(reordered);

      // Persist: update sortOrder for each reordered project
      try {
        await Promise.all(
          reordered.map((p, i) =>
            fetch(`/api/projects/${p.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sortOrder: i }),
            })
          )
        );
      } catch {
        // Revert on failure
        setProjects(projects);
      }
    },
    [projects]
  );

  const handleCollectionDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const oldIndex = collections.findIndex((c) => c.id === active.id);
      const newIndex = collections.findIndex((c) => c.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;

      const reordered = arrayMove(collections, oldIndex, newIndex);
      setCollections(reordered);

      // Persist: update sortOrder for each reordered collection
      try {
        await Promise.all(
          reordered.map((c, i) =>
            fetch(`/api/collections/${c.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sortOrder: i }),
            })
          )
        );
      } catch {
        // Revert on failure
        setCollections(collections);
      }
    },
    [collections]
  );

  const isProjectsActive = pathname.startsWith("/projects");
  const isCollectionsActive = pathname.startsWith("/collections");

  return (
    <SidebarRoot collapsible="icon">
      {/* Header: Logo */}
      <SidebarHeader className="relative border-b border-sidebar-border">
        {/* Corner decorations */}
        <div className="pointer-events-none absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-sidebar-primary/50" />
        <div className="pointer-events-none absolute right-0 top-0 h-3 w-3 border-r-2 border-t-2 border-sidebar-primary/50" />
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip="RepoVault">
              <Link href="/">
                <div
                  className="size-8 shrink-0 rounded-lg"
                  style={{
                    backgroundColor: "var(--primary)",
                    maskImage: "url(/RepoVault-Transparent.svg)",
                    maskSize: "contain",
                    maskRepeat: "no-repeat",
                    maskPosition: "center",
                    WebkitMaskImage: "url(/RepoVault-Transparent.svg)",
                    WebkitMaskSize: "contain",
                    WebkitMaskRepeat: "no-repeat",
                    WebkitMaskPosition: "center",
                  }}
                  role="img"
                  aria-label="RepoVault Logo"
                />
                <span className="text-lg font-bold tracking-wider text-primary">
                  RepoVault
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      {/* Main Navigation */}
      <SidebarContent>
        {/* Primary nav group */}
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItemsBefore.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      tooltip={item.label}
                    >
                      <Link href={item.href}>
                        <Icon />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}

              {/* Collections with expandable sub-items */}
              <DroppableSidebarItem id={DROPPABLE_IDS.collectionParent}>
                <SidebarMenuItem
                  onMouseEnter={isDraggingRepo ? collectionsAutoExpand.handleDragHoverStart : undefined}
                  onMouseLeave={isDraggingRepo ? collectionsAutoExpand.handleDragHoverEnd : undefined}
                >
                  <SidebarMenuButton
                    asChild
                    isActive={isCollectionsActive}
                    tooltip="Collections"
                  >
                    <Link href="/collections">
                      <FolderOpen />
                      <span className="flex-1">
                        Collections
                        {collections.length > 0 && ` (${collections.length})`}
                      </span>
                    </Link>
                  </SidebarMenuButton>
                  {!isCollapsed && collections.length > 0 && (
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCollectionsExpanded(!collectionsExpanded);
                      }}
                      className="absolute right-1 top-1.5 flex size-5 items-center justify-center rounded-md p-0 text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
                    >
                      {collectionsAutoExpand.shouldExpand ? (
                        <ChevronDown className="size-4" />
                      ) : (
                        <ChevronRight className="size-4" />
                      )}
                    </button>
                  )}
                  {/* Expandable collection list with drag-and-drop */}
                  {!isCollapsed && collectionsAutoExpand.shouldExpand && collections.length > 0 && (
                    <SidebarMenuSub>
                      <DndContext
                        id="sidebar-collections-dnd"
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleCollectionDragEnd}
                      >
                        <SortableContext
                          items={collections.slice(0, 10).map((c) => c.id)}
                          strategy={verticalListSortingStrategy}
                        >
                          {collections.slice(0, 10).map((collection) => (
                            <DroppableSidebarItem key={collection.id} id={DROPPABLE_IDS.collection(collection.id)} name={collection.name}>
                              <SortableCollectionItem
                                collection={collection}
                                pathname={pathname}
                              />
                            </DroppableSidebarItem>
                          ))}
                        </SortableContext>
                      </DndContext>
                      {collections.length > 10 && (
                        <SidebarMenuSubItem>
                          <SidebarMenuSubButton asChild size="sm">
                            <Link
                              href="/collections"
                              className="text-primary hover:text-primary/80"
                            >
                              View all
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      )}
                    </SidebarMenuSub>
                  )}
                </SidebarMenuItem>
              </DroppableSidebarItem>

              {/* Projects with expandable sub-items */}
              <DroppableSidebarItem id={DROPPABLE_IDS.projectParent}>
                <SidebarMenuItem
                  onMouseEnter={isDraggingRepo ? projectsAutoExpand.handleDragHoverStart : undefined}
                  onMouseLeave={isDraggingRepo ? projectsAutoExpand.handleDragHoverEnd : undefined}
                >
                  <SidebarMenuButton
                    asChild
                    isActive={isProjectsActive}
                    tooltip="Projects"
                  >
                    <Link href="/projects">
                      <FolderKanban />
                      <span className="flex-1">
                        Projects
                        {projects.length > 0 && ` (${projects.length})`}
                      </span>
                    </Link>
                  </SidebarMenuButton>
                  {!isCollapsed && projects.length > 0 && (
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setProjectsExpanded(!projectsExpanded);
                      }}
                      className="absolute right-1 top-1.5 flex size-5 items-center justify-center rounded-md p-0 text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
                    >
                      {projectsAutoExpand.shouldExpand ? (
                        <ChevronDown className="size-4" />
                      ) : (
                        <ChevronRight className="size-4" />
                      )}
                    </button>
                  )}
                  {/* Expandable project list with drag-and-drop */}
                  {!isCollapsed && projectsAutoExpand.shouldExpand && projects.length > 0 && (
                    <SidebarMenuSub>
                      <DndContext
                        id="sidebar-projects-dnd"
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleProjectDragEnd}
                      >
                        <SortableContext
                          items={projects.slice(0, 10).map((p) => p.id)}
                          strategy={verticalListSortingStrategy}
                        >
                          {projects.slice(0, 10).map((project) => (
                            <DroppableSidebarItem key={project.id} id={DROPPABLE_IDS.project(project.id)} name={project.name}>
                              <SortableProjectItem
                                project={project}
                                pathname={pathname}
                              />
                            </DroppableSidebarItem>
                          ))}
                        </SortableContext>
                      </DndContext>
                      {projects.length > 10 && (
                        <SidebarMenuSubItem>
                          <SidebarMenuSubButton asChild size="sm">
                            <Link
                              href="/projects"
                              className="text-primary hover:text-primary/80"
                            >
                              View all
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      )}
                    </SidebarMenuSub>
                  )}
                </SidebarMenuItem>
              </DroppableSidebarItem>

              {navItemsAfter.map((item) => {
                const Icon = item.icon;
                const isActive = pathname.startsWith(item.href);
                const menuItem = (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      tooltip={item.label}
                    >
                      <Link href={item.href}>
                        <Icon />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
                if (item.href === "/security") {
                  return (
                    <DroppableSidebarItem key={item.href} id={DROPPABLE_IDS.security}>
                      {menuItem}
                    </DroppableSidebarItem>
                  );
                }
                return menuItem;
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* Footer: Theme switcher + User session */}
      <SidebarFooter>
        {/* Theme switcher dots */}
        {!isCollapsed && (
          <div className="px-2 pb-1 flex flex-col gap-2">
            <ThemeSwitcher />
            <GlowSelector />
          </div>
        )}

        {/* User session */}
        <SidebarMenu>
          <SidebarMenuItem>
            {session?.user ? (
              <Dropdown
                align="left"
                side="top"
                items={[
                  {
                    label: "Sign out",
                    icon: <LogOut className="size-3.5" />,
                    onSelect: () => signOut(),
                  },
                ]}
              >
                <SidebarMenuButton
                  size="lg"
                >
                  {session.user.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={session.user.image}
                      alt={session.user.name || "User"}
                      className="size-8 rounded-full border border-primary/30 shrink-0"
                    />
                  ) : (
                    <div className="size-8 rounded-full bg-primary/20 border border-primary/30 shrink-0 flex items-center justify-center text-primary font-bold text-xs">
                      {session.user.name?.charAt(0) || "U"}
                    </div>
                  )}
                  <div className="flex flex-col truncate text-left">
                    <span className="text-sm font-medium text-foreground truncate">
                      {session.user.name}
                    </span>
                    <span className="text-xs text-muted-foreground truncate">
                      GitHub
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
                </SidebarMenuButton>
              </Dropdown>
            ) : (
              <SidebarMenuButton
                size="lg"
                onClick={() => signIn("github")}
              >
                <LogIn className="size-5" />
                <span className="text-sm font-medium">Login</span>
              </SidebarMenuButton>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      {/* Rail for click-to-collapse */}
      <SidebarRail />
    </SidebarRoot>
  );
}
