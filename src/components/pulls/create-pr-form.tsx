"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { GitPullRequest, Loader2 } from "lucide-react";
import { BranchPicker } from "./branch-picker";
import { useCreatePR, useBranches } from "@/hooks/use-pr";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface CreatePRFormProps {
  owner: string;
  repo: string;
  defaultBranch: string;
}

export function CreatePRForm({ owner, repo, defaultBranch }: CreatePRFormProps) {
  const router = useRouter();
  const { data: branchData, isLoading: branchesLoading } = useBranches(owner, repo);
  const createPR = useCreatePR();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [head, setHead] = useState("");
  const [base, setBase] = useState(defaultBranch);
  const [draft, setDraft] = useState(false);
  const [preview, setPreview] = useState(false);

  const branches = branchData?.branches ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !head || !base) return;

    try {
      const result = await createPR.mutateAsync({
        owner,
        repo,
        title,
        body,
        head,
        base,
        draft,
      });
      router.push(`/${owner}/${repo}/pulls/${result.number}`);
    } catch {
      // Error is handled by mutation state
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Branch Selectors */}
      <div className="flex items-end gap-4">
        <div className="flex-1">
          <BranchPicker
            branches={branches}
            selected={base}
            onSelect={setBase}
            label="Base branch"
            defaultBranch={defaultBranch}
          />
        </div>
        <div className="pb-2 text-[#8888aa]">←</div>
        <div className="flex-1">
          <BranchPicker
            branches={branches.filter(
              (b: { name: string }) => b.name !== base
            )}
            selected={head}
            onSelect={setHead}
            label="Compare branch"
            defaultBranch={defaultBranch}
          />
        </div>
      </div>

      {/* Title */}
      <div>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Pull request title"
          className="w-full px-4 py-3 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-lg placeholder-[#8888aa]/50 focus:border-[#00f0ff]/50 focus:outline-none"
          required
        />
      </div>

      {/* Body */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <button
            type="button"
            onClick={() => setPreview(false)}
            className={`px-3 py-1 text-sm rounded ${
              !preview
                ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
                : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
            }`}
          >
            Write
          </button>
          <button
            type="button"
            onClick={() => setPreview(true)}
            className={`px-3 py-1 text-sm rounded ${
              preview
                ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
                : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
            }`}
          >
            Preview
          </button>
        </div>

        {preview ? (
          <div className="min-h-[200px] p-4 bg-[#16162a] border border-[#2a2a3a] rounded-md prose prose-invert prose-sm max-w-none">
            {body ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
            ) : (
              <p className="text-[#8888aa] italic">Nothing to preview</p>
            )}
          </div>
        ) : (
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Describe your changes..."
            rows={10}
            className="w-full px-4 py-3 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm placeholder-[#8888aa]/50 focus:border-[#00f0ff]/50 focus:outline-none resize-y"
          />
        )}
      </div>

      {/* Options */}
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-[#e0e0ff] cursor-pointer">
          <input
            type="checkbox"
            checked={draft}
            onChange={(e) => setDraft(e.target.checked)}
            className="rounded bg-[#16162a] border-[#2a2a3a]"
          />
          Create as draft
        </label>
      </div>

      {/* Submit */}
      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={!title || !head || !base || createPR.isPending}
          className="flex items-center gap-2 px-6 py-2 bg-[#39ff14]/20 border border-[#39ff14]/30 hover:bg-[#39ff14]/30 disabled:opacity-50 disabled:cursor-not-allowed text-[#39ff14] rounded-md font-medium"
        >
          {createPR.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <GitPullRequest className="w-4 h-4" />
          )}
          {draft ? "Create draft pull request" : "Create pull request"}
        </button>

        {createPR.isError && (
          <p className="text-[#ff2d95] text-sm">{createPR.error.message}</p>
        )}
      </div>
    </form>
  );
}
