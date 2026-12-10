"use client";
import { useState, useMemo } from "react";
import { useJobLogs } from "@/hooks/use-actions";
import { useActionsUI } from "@/stores/actions-ui";
import AnsiToHtml from "ansi-to-html";

// escapeXML: true HTML-entity-encodes the raw log payload before ANSI→<span>
// conversion. GitHub Actions logs are attacker-controlled (any browsed repo's
// workflow can echo markup), and this output is injected via dangerouslySetInnerHTML.
const ansiConverter = new AnsiToHtml({ fg: "#d4d4d4", bg: "transparent", newline: true, escapeXML: true });

export function LogViewer({ owner, repo, jobId }: { owner: string; repo: string; jobId: string }) {
  const [showFull, setShowFull] = useState(false);
  const { logSearchTerm, setLogSearchTerm, autoRefresh, toggleAutoRefresh } = useActionsUI();

  const { data, isLoading, refetch } = useJobLogs(
    owner, repo, jobId, showFull ? undefined : 500
  );

  const content = data?.content;
  const filteredContent = useMemo(() => {
    if (!content) return "";
    if (!logSearchTerm) return content;
    return content
      .split("\n")
      .filter((line: string) => line.toLowerCase().includes(logSearchTerm.toLowerCase()))
      .join("\n");
  }, [content, logSearchTerm]);

  const htmlContent = useMemo(() => {
    try {
      return ansiConverter.toHtml(filteredContent);
    } catch {
      return filteredContent;
    }
  }, [filteredContent]);

  if (isLoading) return <div className="p-4 text-gray-400">Loading logs...</div>;
  if (!data) return <div className="p-4 text-gray-500">No logs available</div>;

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-gray-800 bg-gray-900/50">
        {!showFull && data.totalLines > 500 && (
          <button
            onClick={() => setShowFull(true)}
            className="text-sm text-blue-400 hover:text-blue-300"
          >
            Load full log ({data.totalLines} lines)
          </button>
        )}
        <input
          type="text"
          value={logSearchTerm}
          onChange={(e) => setLogSearchTerm(e.target.value)}
          placeholder="Search logs..."
          className="flex-1 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm text-white"
        />
        <label className="flex items-center gap-1.5 text-sm text-gray-400">
          <input
            type="checkbox"
            checked={autoRefresh}
            onChange={toggleAutoRefresh}
            className="rounded bg-gray-800 border-gray-600"
          />
          Auto-refresh
        </label>
        <button
          onClick={() => refetch()}
          className="text-sm text-gray-400 hover:text-white"
        >
          Refresh
        </button>
      </div>

      {/* Log Content */}
      <div className="overflow-auto max-h-[600px] p-4">
        <pre
          className="text-sm font-mono text-gray-300 whitespace-pre-wrap break-words"
          dangerouslySetInnerHTML={{ __html: htmlContent }}
        />
      </div>
    </div>
  );
}
