"use client";

import { useState, useRef, useEffect } from "react";
import { Copy, Check, ChevronDown, Terminal } from "lucide-react";

interface CloneDropdownProps {
  owner: string;
  repoName: string;
}

export function CloneDropdown({ owner, repoName }: CloneDropdownProps) {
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
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#39ff14]/10 border border-[#39ff14]/30 text-[#39ff14] hover:bg-[#39ff14]/20 hover:shadow-[0_0_12px_rgba(57,255,20,0.2)] transition-all"
      >
        <Terminal className="w-3.5 h-3.5" />
        Clone
        <ChevronDown className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-[#16162a] border border-[#ff2d95]/20 rounded-xl shadow-[0_0_30px_rgba(0,0,0,0.5)] z-50 overflow-hidden">
          <div className="p-3 space-y-3">
            {/* HTTPS */}
            <div>
              <label className="text-[10px] uppercase tracking-wider text-[#8888aa] font-medium mb-1 block">
                HTTPS
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  readOnly
                  value={httpsUrl}
                  className="flex-1 bg-[#0a0a14] border border-[#ff2d95]/10 rounded-md px-2.5 py-1.5 text-xs text-[#e0e0ff] font-mono outline-none"
                />
                <button
                  onClick={() => handleCopy(httpsUrl, "https")}
                  className="shrink-0 p-1.5 rounded-md bg-[#0a0a14] border border-[#ff2d95]/10 text-[#8888aa] hover:text-[#00f0ff] hover:border-[#00f0ff]/30 transition-all"
                >
                  {copied === "https" ? (
                    <Check className="w-3.5 h-3.5 text-[#39ff14]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* SSH */}
            <div>
              <label className="text-[10px] uppercase tracking-wider text-[#8888aa] font-medium mb-1 block">
                SSH
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  readOnly
                  value={sshUrl}
                  className="flex-1 bg-[#0a0a14] border border-[#ff2d95]/10 rounded-md px-2.5 py-1.5 text-xs text-[#e0e0ff] font-mono outline-none"
                />
                <button
                  onClick={() => handleCopy(sshUrl, "ssh")}
                  className="shrink-0 p-1.5 rounded-md bg-[#0a0a14] border border-[#ff2d95]/10 text-[#8888aa] hover:text-[#00f0ff] hover:border-[#00f0ff]/30 transition-all"
                >
                  {copied === "ssh" ? (
                    <Check className="w-3.5 h-3.5 text-[#39ff14]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* GitHub CLI */}
            <div>
              <label className="text-[10px] uppercase tracking-wider text-[#8888aa] font-medium mb-1 block">
                GitHub CLI
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  readOnly
                  value={ghCliCmd}
                  className="flex-1 bg-[#0a0a14] border border-[#ff2d95]/10 rounded-md px-2.5 py-1.5 text-xs text-[#e0e0ff] font-mono outline-none"
                />
                <button
                  onClick={() => handleCopy(ghCliCmd, "cli")}
                  className="shrink-0 p-1.5 rounded-md bg-[#0a0a14] border border-[#ff2d95]/10 text-[#8888aa] hover:text-[#00f0ff] hover:border-[#00f0ff]/30 transition-all"
                >
                  {copied === "cli" ? (
                    <Check className="w-3.5 h-3.5 text-[#39ff14]" />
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
