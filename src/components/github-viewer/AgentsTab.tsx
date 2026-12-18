"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Bot,
  FileCode,
  Shield,
  ExternalLink,
  Loader2,
  AlertCircle,
  Workflow,
  Sparkles,
} from "lucide-react";
import { gitHubFileUrl } from "@/lib/repo-code-address";
import type { Tree } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";

/* ---------- Types ---------- */

interface CopilotFile {
  path: string;
  type: string;
}

interface AgentWorkflow {
  name: string;
  path: string;
  usesAgent: boolean;
}

interface AgentsData {
  copilotFiles: CopilotFile[];
  agentWorkflows: AgentWorkflow[];
  loading: boolean;
  error: string | null;
}

interface AgentsTabProps {
  owner: string;
  name: string;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

/* ---------- Main Component ---------- */

export function AgentsTab({ owner, name, onRateLimitUpdate }: AgentsTabProps) {
  const [data, setData] = useState<AgentsData>({
    copilotFiles: [],
    agentWorkflows: [],
    loading: true,
    error: null,
  });

  const fetchAgentData = useCallback(async () => {
    try {
      // Fetch repo tree to find copilot config and agent workflows
      const treeRes = await fetch(
        `/api/github/tree?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}&recursive=true`,
        { credentials: "include" }
      );

      const remaining = treeRes.headers.get("x-ratelimit-remaining");
      const reset = treeRes.headers.get("x-ratelimit-reset");
      if (remaining && reset) {
        onRateLimitUpdate?.(parseInt(remaining), parseInt(reset));
      }

      if (!treeRes.ok) {
        throw new Error(`Failed to fetch repository tree (${treeRes.status})`);
      }

      const treeData: Tree = await treeRes.json();
      const tree = treeData.tree.map((entry) => fromGitHub<{ path: string; type: string }>(entry));

      // Find copilot configuration files
      const copilotFiles = tree.filter(
        (f) =>
          f.path.startsWith(".github/copilot") ||
          f.path === ".github/copilot-instructions.md" ||
          f.path === ".copilot" ||
          f.path.includes("copilot") && f.path.endsWith(".yml") ||
          f.path.includes("copilot") && f.path.endsWith(".yaml")
      );

      // Find GitHub Actions workflows that reference copilot/agent actions
      const workflowFiles = tree.filter(
        (f) =>
          f.path.startsWith(".github/workflows/") &&
          (f.path.endsWith(".yml") || f.path.endsWith(".yaml"))
      );

      // Check workflow files for agent-related content
      const agentWorkflows: AgentWorkflow[] = [];
      for (const wf of workflowFiles.slice(0, 20)) {
        // Heuristic: check file name for agent/copilot keywords
        const fileName = wf.path.split("/").pop() ?? "";
        const usesAgent =
          fileName.toLowerCase().includes("copilot") ||
          fileName.toLowerCase().includes("agent") ||
          fileName.toLowerCase().includes("ai");

        if (usesAgent) {
          agentWorkflows.push({
            name: fileName.replace(/\.(yml|yaml)$/, ""),
            path: wf.path,
            usesAgent: true,
          });
        }
      }

      setData({
        copilotFiles: copilotFiles.map((f) => ({ path: f.path, type: f.type })),
        agentWorkflows,
        loading: false,
        error: null,
      });
    } catch (e) {
      setData((prev) => ({
        ...prev,
        loading: false,
        error: e instanceof Error ? e.message : "Failed to load agent data",
      }));
    }
  }, [owner, name, onRateLimitUpdate]);

  useEffect(() => {
    fetchAgentData();
  }, [fetchAgentData]);

  if (data.loading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin mb-2" />
        <p className="text-sm">Scanning for AI and agent configuration...</p>
      </div>
    );
  }

  if (data.error) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <AlertCircle className="w-8 h-8 mb-2 text-destructive" />
        <p className="text-sm">{data.error}</p>
      </div>
    );
  }

  const hasContent =
    data.copilotFiles.length > 0 || data.agentWorkflows.length > 0;

  if (!hasContent) {
    return (
      <div className="p-6 space-y-6">
        {/* Informative empty state */}
        <div className="flex flex-col items-center text-center py-10 text-muted-foreground">
          <Bot className="w-12 h-12 mb-4 opacity-30" />
          <h3 className="text-sm font-semibold text-foreground mb-2">
            No Agent Configuration Detected
          </h3>
          <p className="text-xs max-w-sm mb-6 leading-relaxed">
            GitHub Copilot and Agents can automate code review, suggest fixes,
            and run AI-powered workflows directly in your repository. No
            Copilot configuration files or agent workflows were found in this
            repository.
          </p>

          <div className="space-y-3 w-full max-w-sm">
            <SectionCard
              icon={<Sparkles className="w-4 h-4" />}
              title="GitHub Copilot"
              description="AI pair programming that suggests code completions and helps write tests."
              link={`https://github.com/${owner}/${name}/settings/copilot`}
              linkLabel="Configure Copilot"
            />
            <SectionCard
              icon={<Shield className="w-4 h-4" />}
              title="Code Scanning"
              description="Automated security analysis powered by AI to find vulnerabilities."
              link={`https://github.com/${owner}/${name}/security/code-scanning`}
              linkLabel="Set up code scanning"
            />
            <SectionCard
              icon={<Workflow className="w-4 h-4" />}
              title="Copilot Agents"
              description="AI agents that can handle issues, create PRs, and automate workflows."
              link="https://docs.github.com/en/copilot/using-github-copilot/using-agents"
              linkLabel="Learn about Agents"
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-6">
      {/* Copilot Configuration */}
      {data.copilotFiles.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <FileCode className="w-4 h-4" />
            Copilot Configuration
          </h3>
          <div className="space-y-1.5">
            {data.copilotFiles.map((f) => (
              <div
                key={f.path}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/30 text-sm"
              >
                <FileCode className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                <span className="font-mono text-xs truncate">{f.path}</span>
                <a
                  href={gitHubFileUrl({ owner, repo: name, branch: "HEAD", path: f.path })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto text-muted-foreground hover:text-foreground"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Agent Workflows */}
      {data.agentWorkflows.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <Workflow className="w-4 h-4" />
            Agent Workflows
          </h3>
          <div className="space-y-1.5">
            {data.agentWorkflows.map((wf) => (
              <div
                key={wf.path}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/30 text-sm"
              >
                <Bot className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                <span className="font-medium">{wf.name}</span>
                <a
                  href={gitHubFileUrl({ owner, repo: name, branch: "HEAD", path: wf.path })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto text-muted-foreground hover:text-foreground"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Repository AI Features */}
      <section>
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <Sparkles className="w-4 h-4" />
          Repository AI Features
        </h3>
        <div className="space-y-2">
          <FeatureRow
            label="Copilot Code Review"
            link={`https://github.com/${owner}/${name}/settings/copilot`}
          />
          <FeatureRow
            label="Dependabot Security Fixes"
            link={`https://github.com/${owner}/${name}/security/dependabot`}
          />
          <FeatureRow
            label="Code Scanning"
            link={`https://github.com/${owner}/${name}/security/code-scanning`}
          />
        </div>
      </section>

      {/* Quick Links */}
      <section>
        <h3 className="text-sm font-semibold mb-3">Quick Links</h3>
        <div className="flex flex-wrap gap-2">
          <QuickLink
            label="Copilot Settings"
            href={`https://github.com/${owner}/${name}/settings/copilot`}
          />
          <QuickLink
            label="Actions"
            href={`https://github.com/${owner}/${name}/actions`}
          />
          <QuickLink
            label="Copilot Docs"
            href="https://docs.github.com/en/copilot"
          />
        </div>
      </section>
    </div>
  );
}

/* ---------- Sub-components ---------- */

function SectionCard({
  icon,
  title,
  description,
  link,
  linkLabel,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  link: string;
  linkLabel: string;
}) {
  return (
    <div className="text-left p-3 rounded-lg border border-border/50 bg-muted/20">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-primary">{icon}</span>
        <span className="text-sm font-medium text-foreground">{title}</span>
      </div>
      <p className="text-xs text-muted-foreground mb-2">{description}</p>
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
      >
        {linkLabel}
        <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
}

function FeatureRow({ label, link }: { label: string; link: string }) {
  return (
    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-muted/30 text-sm">
      <span>{label}</span>
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="text-muted-foreground hover:text-foreground"
      >
        <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </div>
  );
}

function QuickLink({ label, href }: { label: string; href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs bg-muted/50 hover:bg-muted text-foreground transition-colors"
    >
      {label}
      <ExternalLink className="w-3 h-3" />
    </a>
  );
}
