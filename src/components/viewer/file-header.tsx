import { FileCode, Download, ExternalLink, History } from "lucide-react";
import Link from "next/link";

interface FileHeaderProps {
  path: string; size: number; lineCount: number; language: string;
  downloadUrl: string | null; htmlUrl: string | null;
  owner: string; repo: string; branch: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileHeader({ path, size, lineCount, language, downloadUrl, htmlUrl, owner, repo, branch }: FileHeaderProps) {
  return (
    <div className="flex items-center justify-between px-4 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-t-lg">
      <div className="flex items-center gap-3 text-sm">
        <FileCode size={16} className="text-[#b44dff]" />
        <span className="text-[#e0e0ff] font-mono">{path.split("/").pop()}</span>
        <span className="text-[#555570]">{formatBytes(size)}</span>
        <span className="text-[#555570]">{lineCount} lines</span>
        <span className="px-2 py-0.5 text-xs rounded bg-[#2a2a3a] text-[#8888aa]">{language}</span>
      </div>
      <div className="flex items-center gap-2">
        <Link href={`/${owner}/${repo}/commits?path=${encodeURIComponent(path)}`}
          className="p-1.5 text-[#8888aa] hover:text-[#00f0ff] transition-colors" title="History">
          <History size={16} />
        </Link>
        {downloadUrl && (
          <a href={downloadUrl} className="p-1.5 text-[#8888aa] hover:text-[#00f0ff] transition-colors" title="Download" download>
            <Download size={16} />
          </a>
        )}
        {htmlUrl && (
          <a href={htmlUrl} target="_blank" rel="noopener noreferrer"
            className="p-1.5 text-[#8888aa] hover:text-[#00f0ff] transition-colors" title="Open on GitHub">
            <ExternalLink size={16} />
          </a>
        )}
      </div>
    </div>
  );
}
