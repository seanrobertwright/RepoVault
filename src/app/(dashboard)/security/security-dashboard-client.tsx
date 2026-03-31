"use client";

import { useState, useEffect, useCallback } from "react";
import { SecurityDashboard } from "@/components/security/security-dashboard";

interface VaultRepo {
  id: string;
  owner: string;
  name: string;
  fullName: string;
}

type FeatureStatus = "ok" | "not_enabled" | "no_access" | "error";

interface SecurityResponse {
  dependabot: {
    status: FeatureStatus;
    message?: string;
    total: number;
    bySeverity: Record<string, number>;
    alerts: Array<{
      number: number;
      state: string;
      package: { name: string; ecosystem: string } | null;
      severity: string;
      summary: string;
      url: string;
    }>;
  };
  codeScanning: {
    status: FeatureStatus;
    message?: string;
    total: number;
    alerts: Array<{
      number: number;
      state: string;
      rule: string;
      severity: string;
      tool: string;
      url: string;
    }>;
  };
  sbom: {
    status: FeatureStatus;
    message?: string;
    packages: Array<{ name: string; version: string; ecosystem: string }>;
  } | null;
}

export interface RepoSecurityData {
  owner: string;
  name: string;
  fullName: string;
  data: SecurityResponse | null;
  error: string | null;
  loading: boolean;
}

interface SecurityDashboardClientProps {
  repos: VaultRepo[];
}

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 500;

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function SecurityDashboardClient({
  repos,
}: SecurityDashboardClientProps) {
  const [repoSecurityMap, setRepoSecurityMap] = useState<
    Map<string, RepoSecurityData>
  >(() => {
    const initial = new Map<string, RepoSecurityData>();
    for (const repo of repos) {
      initial.set(repo.fullName, {
        owner: repo.owner,
        name: repo.name,
        fullName: repo.fullName,
        data: null,
        error: null,
        loading: true,
      });
    }
    return initial;
  });
  const [scannedCount, setScannedCount] = useState(0);

  const fetchRepoSecurity = useCallback(
    async (repo: VaultRepo): Promise<RepoSecurityData> => {
      try {
        const res = await fetch(
          `/api/github/security?owner=${encodeURIComponent(repo.owner)}&repo=${encodeURIComponent(repo.name)}`
        );
        if (!res.ok) {
          return {
            owner: repo.owner,
            name: repo.name,
            fullName: repo.fullName,
            data: null,
            error: `HTTP ${res.status}`,
            loading: false,
          };
        }
        const data: SecurityResponse = await res.json();
        return {
          owner: repo.owner,
          name: repo.name,
          fullName: repo.fullName,
          data,
          error: null,
          loading: false,
        };
      } catch {
        return {
          owner: repo.owner,
          name: repo.name,
          fullName: repo.fullName,
          data: null,
          error: "Network error",
          loading: false,
        };
      }
    },
    []
  );

  const fetchAll = useCallback(async () => {
    for (let i = 0; i < repos.length; i += BATCH_SIZE) {
      const batch = repos.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(batch.map(fetchRepoSecurity));

      setRepoSecurityMap((prev) => {
        const next = new Map(prev);
        for (const result of results) {
          next.set(result.fullName, result);
        }
        return next;
      });
      setScannedCount((prev) => prev + results.length);

      if (i + BATCH_SIZE < repos.length) {
        await delay(BATCH_DELAY_MS);
      }
    }
  }, [repos, fetchRepoSecurity]);

  useEffect(() => {
    if (repos.length > 0) {
      fetchAll();
    }
  }, [repos.length, fetchAll]);

  const retryRepo = useCallback(
    async (fullName: string) => {
      const repo = repos.find((r) => r.fullName === fullName);
      if (!repo) return;

      setRepoSecurityMap((prev) => {
        const next = new Map(prev);
        next.set(fullName, {
          ...next.get(fullName)!,
          loading: true,
          error: null,
        });
        return next;
      });

      const result = await fetchRepoSecurity(repo);
      setRepoSecurityMap((prev) => {
        const next = new Map(prev);
        next.set(fullName, result);
        return next;
      });
    },
    [repos, fetchRepoSecurity]
  );

  const repoDataArray = Array.from(repoSecurityMap.values());

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Security Overview
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Cross-repo security posture for your vault
        </p>
      </div>
      <SecurityDashboard
        repos={repoDataArray}
        totalRepos={repos.length}
        scannedCount={scannedCount}
        isLoading={scannedCount < repos.length}
        onRetry={retryRepo}
      />
    </div>
  );
}
