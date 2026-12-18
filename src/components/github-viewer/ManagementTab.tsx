"use client";

import { useState, useEffect } from "react";
import {
  GitBranch,
  Settings,
  Users,
  Shield,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { GeneralSettings } from "./settings/GeneralSettings";
import { CollaboratorsSettings } from "./settings/CollaboratorsSettings";
import { BranchRulesSettings } from "./settings/BranchRulesSettings";
import { DangerZoneSettings } from "./settings/DangerZoneSettings";
import type { BranchList } from "@/generated/api-types";
import { branchesOf } from "@/hooks/use-pr";

interface ManagementTabProps {
  owner: string;
  name: string;
  defaultBranch?: string;
  isOwner?: boolean;
  isArchived?: boolean;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
  onRepoDeleted?: () => void;
}

interface BranchItem {
  name: string;
  protected: boolean;
}

type SettingsSection = "general" | "collaborators" | "branches" | "danger";

export function ManagementTab({
  owner,
  name,
  defaultBranch,
  isOwner,
  isArchived,
  onRateLimitUpdate,
  onRepoDeleted,
}: ManagementTabProps) {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSection, setExpandedSection] =
    useState<SettingsSection | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function fetchBranches() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/github/branches?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
          { credentials: "include" }
        );

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (!cancelled) setError(data.error || `Error ${res.status}`);
          return;
        }

        const data: BranchList = await res.json();
        if (cancelled) return;
        setBranches(branchesOf(data));
        if (onRateLimitUpdate) {
          onRateLimitUpdate(data.rateLimitRemaining, data.rateLimitReset);
        }
      } catch {
        if (!cancelled) setError("Failed to load branches");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchBranches();
    return () => {
      cancelled = true;
    };
  }, [owner, name]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleSection = (section: SettingsSection) => {
    setExpandedSection((prev) => (prev === section ? null : section));
  };

  // Loading skeleton
  if (loading) {
    const widths = ["70%", "55%", "65%", "50%", "60%", "45%"];
    return (
      <div className="flex flex-col gap-2 px-4 py-4">
        {widths.map((w, i) => (
          <div
            key={i}
            className="h-10 bg-card rounded-lg animate-pulse"
            style={{ width: w, animationDelay: `${i * 0.05}s` }}
          />
        ))}
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="mx-4 my-4">
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
          <p>Failed to load branches. Check your connection and try again.</p>
        </div>
      </div>
    );
  }

  // Empty state
  if (branches.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4">
        <GitBranch className="w-8 h-8 text-muted-foreground/40 mb-3" />
        <p className="text-foreground text-sm font-bold">No branches found</p>
        <p className="text-xs text-muted-foreground mt-1">
          Visit GitHub to manage branches for this repository.
        </p>
      </div>
    );
  }

  const settingsSections: {
    id: SettingsSection;
    icon: typeof Settings;
    label: string;
    danger: boolean;
  }[] = [
    { id: "general", icon: Settings, label: "General", danger: false },
    {
      id: "collaborators",
      icon: Users,
      label: "Collaborators",
      danger: false,
    },
    { id: "branches", icon: Shield, label: "Branch Rules", danger: false },
    {
      id: "danger",
      icon: AlertTriangle,
      label: "Danger Zone",
      danger: true,
    },
  ];

  return (
    <div className="px-4 py-4">
      {/* Branch list */}
      <h3 className="text-sm font-bold text-foreground mb-3">Branches</h3>
      <div className="flex flex-col gap-2">
        {branches.map((branch) => (
          <div
            key={branch.name}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-card/50 border border-destructive/10"
          >
            <GitBranch className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-sm text-foreground flex-1 truncate">
              {branch.name}
            </span>
            {branch.name === defaultBranch && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary">
                default
              </span>
            )}
            {branch.protected && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-destructive/10 border border-destructive/20 text-destructive">
                protected
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Settings sections (only for repo owners) */}
      {isOwner && (
        <>
          <h3 className="text-sm font-bold text-foreground mt-6 mb-3">
            Repository Settings
          </h3>
          <div className="flex flex-col gap-2">
            {settingsSections.map((section) => {
              const Icon = section.icon;
              const isExpanded = expandedSection === section.id;
              return (
                <div key={section.id}>
                  <button
                    onClick={() => toggleSection(section.id)}
                    className="w-full group flex items-center gap-2 px-4 py-3 rounded-lg bg-card/30 border border-destructive/10 hover:bg-card/60 hover:border-primary/30 transition-all text-left"
                  >
                    <Icon
                      className={`w-4 h-4 ${
                        section.danger
                          ? "text-destructive"
                          : "text-muted-foreground group-hover:text-primary transition-colors"
                      }`}
                    />
                    <span className="text-sm text-foreground flex-1">
                      {section.label}
                    </span>
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    )}
                  </button>
                  {isExpanded && (
                    <div className="mt-2 ml-2 mr-2 mb-2 p-4 rounded-lg bg-card/20 border border-destructive/10">
                      {section.id === "general" && (
                        <GeneralSettings owner={owner} name={name} />
                      )}
                      {section.id === "collaborators" && (
                        <CollaboratorsSettings owner={owner} name={name} />
                      )}
                      {section.id === "branches" && (
                        <BranchRulesSettings
                          owner={owner}
                          name={name}
                          branches={branches}
                        />
                      )}
                      {section.id === "danger" && (
                        <DangerZoneSettings
                          owner={owner}
                          name={name}
                          isArchived={isArchived}
                          onRepoDeleted={onRepoDeleted}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
