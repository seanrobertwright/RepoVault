"use client";

import { useState, useRef, useEffect, useId } from "react";
import { Copy, Check, ChevronDown, Terminal } from "lucide-react";

interface CloneDropdownProps {
  owner: string;
  repoName: string;
}

export function CloneDropdown({ owner, repoName }: CloneDropdownProps) {
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const httpsUrl = `https://github.com/${owner}/${repoName}.git`;
  const sshUrl = `git@github.com:${owner}/${repoName}.git`;
  const ghCliCmd = `gh repo clone ${owner}/${repoName}`;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handleCopy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // Fallback
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-chart-5/10 border border-chart-5/30 text-chart-5 hover:bg-chart-5/20 hover:shadow-[var(--glow-muted)] transition-all"
      >
        <Terminal className="w-3.5 h-3.5" />
        Clone
        <ChevronDown className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-card border border-destructive/20 rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] z-50 overflow-hidden">
          <div className="p-3 space-y-3">
            {/* HTTPS */}
            <div>
              <label htmlFor={`${formId}-https`} className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-1 block">
                HTTPS
              </label>
              <div className="flex items-center gap-1.5">
                <input id={`${formId}-https`}
                  readOnly
                  value={httpsUrl}
                  className="flex-1 bg-background border border-destructive/10 rounded-md px-2.5 py-1.5 text-xs text-foreground font-mono outline-none"
                />
                <button
                  onClick={() => handleCopy(httpsUrl, "https")}
                  className="shrink-0 p-1.5 rounded-md bg-background border border-destructive/10 text-muted-foreground hover:text-primary hover:border-primary/30 transition-all"
                >
                  {copied === "https" ? (
                    <Check className="w-3.5 h-3.5 text-chart-5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* SSH */}
            <div>
              <label htmlFor={`${formId}-ssh`} className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-1 block">
                SSH
              </label>
              <div className="flex items-center gap-1.5">
                <input id={`${formId}-ssh`}
                  readOnly
                  value={sshUrl}
                  className="flex-1 bg-background border border-destructive/10 rounded-md px-2.5 py-1.5 text-xs text-foreground font-mono outline-none"
                />
                <button
                  onClick={() => handleCopy(sshUrl, "ssh")}
                  className="shrink-0 p-1.5 rounded-md bg-background border border-destructive/10 text-muted-foreground hover:text-primary hover:border-primary/30 transition-all"
                >
                  {copied === "ssh" ? (
                    <Check className="w-3.5 h-3.5 text-chart-5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* GitHub CLI */}
            <div>
              <label htmlFor={`${formId}-cli`} className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-1 block">
                GitHub CLI
              </label>
              <div className="flex items-center gap-1.5">
                <input id={`${formId}-cli`}
                  readOnly
                  value={ghCliCmd}
                  className="flex-1 bg-background border border-destructive/10 rounded-md px-2.5 py-1.5 text-xs text-foreground font-mono outline-none"
                />
                <button
                  onClick={() => handleCopy(ghCliCmd, "cli")}
                  className="shrink-0 p-1.5 rounded-md bg-background border border-destructive/10 text-muted-foreground hover:text-primary hover:border-primary/30 transition-all"
                >
                  {copied === "cli" ? (
                    <Check className="w-3.5 h-3.5 text-chart-5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
