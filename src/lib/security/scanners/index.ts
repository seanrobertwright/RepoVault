import type { Finding } from "../types";
import type { ScanTestId } from "../types";
import type { Octokit } from "octokit";
import { scanSecrets } from "./secrets";
import { scanExecutables } from "./executables";
import { scanSupplyChain } from "./supply-chain";
import { scanLicense } from "./license";
import { scanDependencyHealth } from "./dependency-health";
import { scanCustomRules } from "./custom-rules";
import { scanDependabot } from "./dependabot";
import { scanCodeScanning } from "./code-scanning";
import { scanSbom } from "./sbom";
import { scanSkillAudit } from "./skill-audit";

type LocalScanner = (repoDir: string) => Promise<Finding[]>;
type GitHubScanner = (octokit: Octokit, owner: string, repo: string) => Promise<Finding[]>;

const localScanners: Record<string, LocalScanner> = {
  secrets: scanSecrets,
  executables: scanExecutables,
  "supply-chain": scanSupplyChain,
  license: scanLicense,
  "dependency-health": scanDependencyHealth,
  "custom-rules": scanCustomRules,
  "skill-audit": scanSkillAudit,
};

const githubScanners: Record<string, GitHubScanner> = {
  dependabot: scanDependabot,
  "code-scanning": scanCodeScanning,
  sbom: scanSbom,
};

export const LOCAL_SCANNER_IDS = Object.keys(localScanners) as ScanTestId[];
export const GITHUB_SCANNER_IDS = Object.keys(githubScanners) as ScanTestId[];

export function getLocalScanner(id: string): LocalScanner | undefined {
  return localScanners[id];
}

export function getGitHubScanner(id: string): GitHubScanner | undefined {
  return githubScanners[id];
}
