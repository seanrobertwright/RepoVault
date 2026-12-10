"use client";
import { useState } from "react";
import { useRouter } from "@/shell/navigation";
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
  const { data: branchData } = useBranches(owner, repo);
  const createPR = useCreatePR();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [head, setHead] = useState("");
  const [base, setBase] = useState(defaultBranch);
  const [draft, setDraft] = useState(false);
  const [preview, setPreview] = useState(false);

  const branches = branchData?.items ?? [];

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
        <div className="pb-2 text-muted-foreground">←</div>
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
          aria-label="Title"
          className="w-full px-4 py-3 bg-card border border-border rounded-md text-foreground text-lg placeholder-muted-foreground/50 focus:border-primary/50 focus:outline-none"
          required
        />
      </div>

      {/* Body */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <button
            type="button"
            onClick={() => setPreview(false)}
            aria-pressed={!preview}
            className={`px-3 py-1 text-sm rounded ${
              !preview
                ? "bg-primary/15 text-primary border border-primary/30"
                : "text-muted-foreground hover:text-foreground border border-transparent"
            }`}
          >
            Write
          </button>
          <button
            type="button"
            onClick={() => setPreview(true)}
            aria-pressed={preview}
            className={`px-3 py-1 text-sm rounded ${
              preview
                ? "bg-primary/15 text-primary border border-primary/30"
                : "text-muted-foreground hover:text-foreground border border-transparent"
            }`}
          >
            Preview
          </button>
        </div>

        {preview ? (
          <div className="min-h-[200px] p-4 bg-card border border-border rounded-md prose prose-invert prose-sm max-w-none">
            {body ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
            ) : (
              <p className="text-muted-foreground italic">Nothing to preview</p>
            )}
          </div>
        ) : (
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Describe your changes..."
            aria-label="Description"
            rows={10}
            className="w-full px-4 py-3 bg-card border border-border rounded-md text-foreground text-sm placeholder-muted-foreground/50 focus:border-primary/50 focus:outline-none resize-y"
          />
        )}
      </div>

      {/* Options */}
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={draft}
            onChange={(e) => setDraft(e.target.checked)}
            className="rounded bg-card border-border"
          />
          Create as draft
        </label>
      </div>

      {/* Submit */}
      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={!title || !head || !base || createPR.isPending}
          className="flex items-center gap-2 px-6 py-2 bg-chart-5/20 border border-chart-5/30 hover:bg-chart-5/30 disabled:opacity-50 disabled:cursor-not-allowed text-chart-5 rounded-md font-medium"
        >
          {createPR.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <GitPullRequest className="w-4 h-4" />
          )}
          {draft ? "Create draft pull request" : "Create pull request"}
        </button>

        {createPR.isError && (
          <p className="text-destructive text-sm">{createPR.error.message}</p>
        )}
      </div>
    </form>
  );
}
