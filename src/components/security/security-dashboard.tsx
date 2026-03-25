"use client";

import { Shield } from "lucide-react";
import type { RepoSecurityData } from "@/app/(dashboard)/security/security-dashboard-client";

interface SecurityDashboardProps {
  repos: RepoSecurityData[];
  totalRepos: number;
  scannedCount: number;
  isLoading: boolean;
  onRetry: (fullName: string) => void;
}

export function SecurityDashboard({
  repos,
  totalRepos,
  scannedCount,
  isLoading,
  onRetry,
}: SecurityDashboardProps) {
  // Placeholder — Task 2 will implement full dashboard
  return (
    <div className="text-muted-foreground text-center py-12">
      <Shield className="size-12 mx-auto mb-4 text-primary/40" />
      <p>Loading security data... ({scannedCount}/{totalRepos} repos scanned)</p>
    </div>
  );
}
