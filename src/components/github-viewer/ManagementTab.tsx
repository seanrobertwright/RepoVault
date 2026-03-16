"use client";

import { useState, useEffect, useCallback } from "react";
import {
  GitBranch,
  Settings,
  Users,
  Shield,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";

interface ManagementTabProps {
  owner: string;
  name: string;
  defaultBranch?: string;
  isOwner?: boolean;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

interface BranchItem {
  name: string;
  protected: boolean;
}

export function ManagementTab({
  owner,
  name,
  defaultBranch,
  isOwner,
  onRateLimitUpdate,
}: ManagementTabProps) {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBranches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/github/branches?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
        { credentials: "include" }
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || `Error ${res.status}`);
        return;
      }

      const data = await res.json();
      setBranches(data.items);
      if (onRateLimitUpdate) {
        onRateLimitUpdate(data.rateLimitRemaining, data.rateLimitReset);
      }
    } catch {
      setError("Failed to load branches");
    } finally {
      setLoading(false);
    }
  }, [owner, name, onRateLimitUpdate]);

  useEffect(() => {
    fetchBranches();
  }, [owner, name]); // eslint-disable-line react-hooks/exhaustive-deps

  // Loading skeleton
  if (loading) {
    const widths = ["70%", "55%", "65%", "50%", "60%", "45%"];
    return (
      <div className="flex flex-col gap-2 px-4 py-4">
        {widths.map((w, i) => (
          <div
            key={i}
            className="h-10 bg-[#16162a] rounded-lg animate-pulse"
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
        <div className="bg-[#ff2d95]/10 border border-[#ff2d95]/30 rounded-xl p-4 text-sm text-[#ff2d95]">
          <p>Failed to load branches. Check your connection and try again.</p>
        </div>
      </div>
    );
  }

  // Empty state
  if (branches.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4">
        <GitBranch className="w-8 h-8 text-[#8888aa]/40 mb-3" />
        <p className="text-[#e0e0ff] text-sm font-bold">No branches found</p>
        <p className="text-xs text-[#8888aa] mt-1">
          Visit GitHub to manage branches for this repository.
        </p>
      </div>
    );
  }

  const settingsLinks = [
    {
      href: `https://github.com/${owner}/${name}/settings`,
      icon: Settings,
      label: "General",
      danger: false,
    },
    {
      href: `https://github.com/${owner}/${name}/settings/access`,
      icon: Users,
      label: "Collaborators",
      danger: false,
    },
    {
      href: `https://github.com/${owner}/${name}/settings/branches`,
      icon: Shield,
      label: "Branch Rules",
      danger: false,
    },
    {
      href: `https://github.com/${owner}/${name}/settings#danger-zone`,
      icon: AlertTriangle,
      label: "Danger Zone",
      danger: true,
    },
  ];

  return (
    <div className="px-4 py-4">
      {/* Branch list */}
      <h3 className="text-sm font-bold text-[#e0e0ff] mb-3">Branches</h3>
      <div className="flex flex-col gap-2">
        {branches.map((branch) => (
          <div
            key={branch.name}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#16162a]/50 border border-[#ff2d95]/10"
          >
            <GitBranch className="w-3.5 h-3.5 text-[#8888aa]" />
            <span className="text-sm text-[#e0e0ff] flex-1 truncate">
              {branch.name}
            </span>
            {branch.name === defaultBranch && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-[#00f0ff]/10 border border-[#00f0ff]/20 text-[#00f0ff]">
                default
              </span>
            )}
            {branch.protected && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-[#ff6e27]/10 border border-[#ff6e27]/20 text-[#ff6e27]">
                protected
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Settings deep-links (only for repo owners) */}
      {isOwner && (
        <>
          <h3 className="text-sm font-bold text-[#e0e0ff] mt-6 mb-3">
            Repository Settings
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {settingsLinks.map((link) => {
              const Icon = link.icon;
              return (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-2 px-4 py-3 rounded-lg bg-[#16162a]/30 border border-[#ff2d95]/10 hover:bg-[#16162a]/60 hover:border-[#00f0ff]/30 transition-all"
                >
                  <Icon
                    className={`w-4 h-4 ${
                      link.danger
                        ? "text-[#ff2d95]"
                        : "text-[#8888aa] group-hover:text-[#00f0ff] transition-colors"
                    }`}
                  />
                  <span className="text-sm text-[#e0e0ff]">{link.label}</span>
                </a>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
