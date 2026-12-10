"use client";

import { useState, useEffect, useMemo, useCallback, useId } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Search, Globe, Loader2, Info } from "lucide-react";
import { SCAN_TESTS, SCAN_PRESETS } from "@/lib/security/types";
import type { ScanTestId } from "@/lib/security/types";

// ---------- Types ----------

export interface NewReportDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: {
    repoName: string;
    repoUrl: string;
    isExternal: boolean;
    preset: string;
    selectedTests: string[];
  }) => void;
  defaultPreset: string;
  defaultRepoName?: string;
}

interface VaultRepo {
  id: string;
  owner: string;
  name: string;
  fullName: string;
}

// ---------- Component ----------

export function NewReportDialog({ open, onClose, onSubmit, defaultPreset, defaultRepoName }: NewReportDialogProps) {
  const [step, setStep] = useState<1 | 2>(1);

  // Step 1 state
  const formId = useId();
  const [repoSearch, setRepoSearch] = useState(defaultRepoName ?? "");
  const [vaultRepos, setVaultRepos] = useState<VaultRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState<{ name: string; url: string; isExternal: boolean } | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);

  // Step 2 state
  const [activePreset, setActivePreset] = useState(defaultPreset);
  const [selectedTests, setSelectedTests] = useState<Set<ScanTestId>>(new Set());

  // Reset when dialog opens
  useEffect(() => {
    if (open) {
      setStep(1);
      setRepoSearch(defaultRepoName ?? "");
      setSelectedRepo(null);
      setExternalUrl("");
      setShowDropdown(false);
      setActivePreset(defaultPreset);
      setSelectedTests(new Set(SCAN_PRESETS[defaultPreset]?.tests ?? []));
    }
  }, [open, defaultPreset, defaultRepoName]);

  // Fetch vault repos on open
  useEffect(() => {
    if (!open) return;
    setLoadingRepos(true);
    fetch("/api/repos?limit=500")
      .then(async (res) => {
        if (res.ok) {
          const data = await res.json();
          // Normalize: API may return array directly or { repos: [...] }
          const repos: VaultRepo[] = Array.isArray(data) ? data : (data.repos ?? []);
          setVaultRepos(repos);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingRepos(false));
  }, [open]);

  // Filter repos by search
  const filteredRepos = useMemo(() => {
    if (!repoSearch.trim()) return vaultRepos;
    const q = repoSearch.toLowerCase();
    return vaultRepos.filter(
      (r) => r.fullName.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)
    );
  }, [vaultRepos, repoSearch]);

  // Preset handling
  const applyPreset = useCallback((presetKey: string) => {
    const preset = SCAN_PRESETS[presetKey];
    if (preset) {
      setActivePreset(presetKey);
      setSelectedTests(new Set(preset.tests));
    } else {
      // "custom" — leave tests as-is
      setActivePreset("custom");
    }
  }, []);

  const toggleTest = useCallback((testId: ScanTestId) => {
    setSelectedTests((prev) => {
      const next = new Set(prev);
      if (next.has(testId)) {
        next.delete(testId);
      } else {
        next.add(testId);
      }
      // Check if current set matches a preset
      setActivePreset("custom");
      return next;
    });
  }, []);

  // Determine if repo is selected (either vault or external)
  const hasRepo = selectedRepo !== null || externalUrl.trim().length > 0;

  const handleSelectVaultRepo = (repo: VaultRepo) => {
    setSelectedRepo({
      name: repo.fullName,
      url: `https://github.com/${repo.fullName}`,
      isExternal: false,
    });
    setRepoSearch(repo.fullName);
    setExternalUrl("");
    setShowDropdown(false);
  };

  // Auto-select matching vault repo when defaultRepoName is provided
  useEffect(() => {
    if (defaultRepoName && vaultRepos.length > 0) {
      const match = vaultRepos.find(
        (r) => r.fullName.toLowerCase() === defaultRepoName.toLowerCase()
      );
      if (match) {
        handleSelectVaultRepo(match);
      }
    }
  }, [defaultRepoName, vaultRepos]);

  const handleExternalUrlChange = (url: string) => {
    setExternalUrl(url);
    if (url.trim()) {
      // Extract repo name from URL
      const match = url.match(/github\.com\/([^/]+\/[^/]+)/);
      const name = match ? match[1].replace(/\.git$/, "") : url;
      setSelectedRepo({
        name,
        url: url.trim(),
        isExternal: true,
      });
      setRepoSearch("");
    } else {
      if (selectedRepo?.isExternal) {
        setSelectedRepo(null);
      }
    }
  };

  const handleSubmit = () => {
    if (!selectedRepo) return;
    onSubmit({
      repoName: selectedRepo.name,
      repoUrl: selectedRepo.url,
      isExternal: selectedRepo.isExternal,
      preset: activePreset,
      selectedTests: Array.from(selectedTests),
    });
  };

  const localTests = SCAN_TESTS.filter((t) => t.group === "local");
  const githubTests = SCAN_TESTS.filter((t) => t.group === "github");

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {step === 1 ? "New Security Report" : "Select Tests"}
          </DialogTitle>
        </DialogHeader>

        {step === 1 && (
          <div className="flex flex-col gap-4">
            {/* Vault repo search */}
            <div>
              <label htmlFor={`${formId}-vault`} className="text-sm font-medium text-foreground mb-1.5 block">
                Search your vault repos
              </label>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input id={`${formId}-vault`}
                  value={repoSearch}
                  onChange={(e) => {
                    setRepoSearch(e.target.value);
                    setShowDropdown(true);
                    if (selectedRepo && !selectedRepo.isExternal) {
                      setSelectedRepo(null);
                    }
                  }}
                  onFocus={() => setShowDropdown(true)}
                  placeholder="Search repos..."
                  className="pl-8"
                />
                {showDropdown && repoSearch.trim() && (
                  <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-md shadow-md max-h-48 overflow-y-auto">
                    {loadingRepos ? (
                      <div className="p-3 text-sm text-muted-foreground flex items-center gap-2">
                        <Loader2 className="size-3 animate-spin" />
                        Loading...
                      </div>
                    ) : filteredRepos.length === 0 ? (
                      <div className="p-3 text-sm text-muted-foreground">
                        No repos found
                      </div>
                    ) : (
                      filteredRepos.map((repo) => (
                        <button
                          key={repo.id}
                          onClick={() => handleSelectVaultRepo(repo)}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors"
                        >
                          {repo.fullName}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Divider */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-border" />
              <span className="text-xs text-muted-foreground">or</span>
              <div className="flex-1 h-px bg-border" />
            </div>

            {/* External URL */}
            <div>
              <label htmlFor={`${formId}-url`} className="text-sm font-medium text-foreground mb-1.5 flex items-center gap-1.5">
                <Globe className="size-3.5" />
                External repository URL
              </label>
              <Input id={`${formId}-url`}
                value={externalUrl}
                onChange={(e) => handleExternalUrlChange(e.target.value)}
                placeholder="https://github.com/owner/repo"
              />
            </div>

            {/* Selected indicator */}
            {selectedRepo && (
              <div className="text-sm text-muted-foreground bg-muted/50 rounded-lg px-3 py-2">
                Selected: <span className="font-medium text-foreground">{selectedRepo.name}</span>
                {selectedRepo.isExternal && (
                  <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-purple-500/15 text-purple-400">
                    External
                  </span>
                )}
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                disabled={!hasRepo}
                onClick={() => setStep(2)}
              >
                Next: Select Tests
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col gap-4">
            {/* Preset buttons */}
            <div>
              <div id={`${formId}-preset`} className="text-sm font-medium text-foreground mb-2 block">
                Preset
              </div>
              <div className="flex gap-2" role="group" aria-labelledby={`${formId}-preset`}>
                {Object.entries(SCAN_PRESETS).map(([key, preset]) => (
                  <Button
                    key={key}
                    variant={activePreset === key ? "default" : "outline"}
                    size="sm"
                    onClick={() => applyPreset(key)}
                  >
                    {preset.icon} {preset.label}
                  </Button>
                ))}
                <Button
                  variant={activePreset === "custom" ? "default" : "outline"}
                  size="sm"
                  onClick={() => applyPreset("custom")}
                >
                  Custom
                </Button>
              </div>
            </div>

            {/* Local Source Scans */}
            <div>
              <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                Local Source Scans
              </h3>
              <div className="flex flex-col gap-1">
                {localTests.map((test) => (
                  <label
                    key={test.id}
                    className="flex items-start gap-3 px-3 py-2 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedTests.has(test.id)}
                      onChange={() => toggleTest(test.id)}
                      className="mt-0.5 accent-primary"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-foreground">
                        {test.icon} {test.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {test.description}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* GitHub API Scans */}
            <div>
              <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                GitHub API Scans
              </h3>
              <div className="flex items-start gap-2 px-3 py-2 mb-1 rounded-lg bg-blue-500/5 border border-blue-500/10">
                <Info className="size-3.5 text-blue-400 mt-0.5 shrink-0" />
                <span className="text-xs text-muted-foreground">
                  GitHub API scans require the repo to have security features enabled and appropriate access permissions.
                </span>
              </div>
              <div className="flex flex-col gap-1">
                {githubTests.map((test) => (
                  <label
                    key={test.id}
                    className="flex items-start gap-3 px-3 py-2 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedTests.has(test.id)}
                      onChange={() => toggleTest(test.id)}
                      className="mt-0.5 accent-primary"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-foreground">
                        {test.icon} {test.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {test.description}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setStep(1)}>
                <ArrowLeft className="size-4" />
                Back
              </Button>
              <Button
                disabled={selectedTests.size === 0}
                onClick={handleSubmit}
              >
                Run Security Report
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
