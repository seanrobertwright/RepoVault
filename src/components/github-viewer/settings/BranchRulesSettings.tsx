"use client";

import { useState, useCallback } from "react";
import {
  Shield,
  ChevronDown,
  ChevronRight,
  Loader2,
  Check,
  X,
} from "lucide-react";
import type { BranchProtection, ErrorBody } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";

interface BranchRulesSettingsProps {
  owner: string;
  name: string;
  branches: { name: string; protected: boolean }[];
}

interface ProtectionRules {
  required_status_checks: {
    strict: boolean;
    contexts: string[];
  } | null;
  enforce_admins: { enabled: boolean } | null;
  required_pull_request_reviews: {
    required_approving_review_count: number;
    dismiss_stale_reviews: boolean;
    require_code_owner_reviews: boolean;
  } | null;
  restrictions: unknown | null;
  allow_force_pushes: { enabled: boolean } | null;
  allow_deletions: { enabled: boolean } | null;
  required_linear_history: { enabled: boolean } | null;
  required_signatures: { enabled: boolean } | null;
}

export function BranchRulesSettings({
  owner,
  name,
  branches,
}: BranchRulesSettingsProps) {
  const [expandedBranch, setExpandedBranch] = useState<string | null>(null);
  const [rules, setRules] = useState<Record<string, ProtectionRules | null>>(
    {}
  );
  const [loadingBranch, setLoadingBranch] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchProtection = useCallback(
    async (branch: string) => {
      if (rules[branch] !== undefined) return;
      setLoadingBranch(branch);
      setError(null);
      try {
        const res = await fetch(
          `/api/github/repos/branch-protection?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}&branch=${encodeURIComponent(branch)}`,
          { credentials: "include" }
        );
        if (!res.ok) {
          const data: Partial<ErrorBody> = await res.json().catch(() => ({}));
          setError(data.error || `Error ${res.status}`);
          return;
        }
        const data: BranchProtection = await res.json();
        setRules((prev) => ({
          ...prev,
          [branch]: data.protected && data.rules ? fromGitHub<ProtectionRules>(data.rules) : null,
        }));
      } catch {
        setError("Failed to load protection rules");
      } finally {
        setLoadingBranch(null);
      }
    },
    [owner, name, rules]
  );

  const toggleBranch = (branch: string) => {
    if (expandedBranch === branch) {
      setExpandedBranch(null);
    } else {
      setExpandedBranch(branch);
      fetchProtection(branch);
    }
  };

  const RuleRow = ({
    label,
    enabled,
  }: {
    label: string;
    enabled: boolean;
  }) => (
    <div className="flex items-center gap-2 text-xs">
      {enabled ? (
        <Check className="w-3 h-3 text-green-500" />
      ) : (
        <X className="w-3 h-3 text-muted-foreground/50" />
      )}
      <span className={enabled ? "text-foreground" : "text-muted-foreground"}>
        {label}
      </span>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 mb-1">
        <Shield className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-bold text-foreground">
          Branch Protection Rules
        </span>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-2 text-xs text-destructive">
          {error}
        </div>
      )}

      {branches.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-4">
          No branches found
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {branches.map((branch) => (
            <div key={branch.name}>
              <button
                onClick={() => toggleBranch(branch.name)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-card/50 border border-destructive/10 hover:bg-card/80 transition-colors text-left"
              >
                {expandedBranch === branch.name ? (
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                )}
                <span className="text-sm text-foreground flex-1 truncate">
                  {branch.name}
                </span>
                {branch.protected && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-destructive/10 border border-destructive/20 text-destructive">
                    protected
                  </span>
                )}
              </button>

              {expandedBranch === branch.name && (
                <div className="ml-4 mt-1.5 p-3 rounded-lg bg-card/30 border border-destructive/10">
                  {loadingBranch === branch.name ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Loading protection rules...
                    </div>
                  ) : rules[branch.name] === null ? (
                    <p className="text-xs text-muted-foreground">
                      No protection rules configured
                    </p>
                  ) : rules[branch.name] ? (
                    <div className="flex flex-col gap-1.5">
                      <RuleRow
                        label="Require status checks before merging"
                        enabled={
                          !!rules[branch.name]!.required_status_checks
                        }
                      />
                      {rules[branch.name]!.required_status_checks?.strict && (
                        <div className="ml-5 text-xs text-muted-foreground">
                          Require branches to be up to date
                        </div>
                      )}
                      <RuleRow
                        label="Require pull request reviews"
                        enabled={
                          !!rules[branch.name]!.required_pull_request_reviews
                        }
                      />
                      {rules[branch.name]!.required_pull_request_reviews && (
                        <div className="ml-5 text-xs text-muted-foreground">
                          {
                            rules[branch.name]!
                              .required_pull_request_reviews!
                              .required_approving_review_count
                          }{" "}
                          approval(s) required
                        </div>
                      )}
                      <RuleRow
                        label="Enforce for admins"
                        enabled={
                          !!rules[branch.name]!.enforce_admins?.enabled
                        }
                      />
                      <RuleRow
                        label="Require signed commits"
                        enabled={
                          !!rules[branch.name]!.required_signatures?.enabled
                        }
                      />
                      <RuleRow
                        label="Require linear history"
                        enabled={
                          !!rules[branch.name]!.required_linear_history
                            ?.enabled
                        }
                      />
                      <RuleRow
                        label="Allow force pushes"
                        enabled={
                          !!rules[branch.name]!.allow_force_pushes?.enabled
                        }
                      />
                      <RuleRow
                        label="Allow deletions"
                        enabled={
                          !!rules[branch.name]!.allow_deletions?.enabled
                        }
                      />
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
