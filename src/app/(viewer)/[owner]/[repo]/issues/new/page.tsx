"use client";

import { useState, use } from "react";
import { useRouter } from "next/navigation";
import { useCreateIssue, useLabels, useMilestones } from "@/hooks/use-issues";
import { LabelBadge } from "@/components/issues/label-badge";
import { ChevronDown } from "lucide-react";

export default function NewIssuePage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);
  const router = useRouter();
  const createMutation = useCreateIssue(owner, repo);
  const creating = createMutation.isPending;
  const error = createMutation.error;
  const { data: labelsData } = useLabels(owner, repo);
  const availableLabels: Array<{ name: string; color: string; description?: string }> = Array.isArray(labelsData) ? labelsData : [];
  const { data: milestonesData } = useMilestones(owner, repo);
  const availableMilestones: Array<{ number: number; title: string }> = Array.isArray(milestonesData) ? milestonesData : [];

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [selectedMilestone, setSelectedMilestone] = useState<number | undefined>();
  const [showLabelDropdown, setShowLabelDropdown] = useState(false);
  const [showMilestoneDropdown, setShowMilestoneDropdown] = useState(false);

  const toggleLabel = (name: string) => {
    setSelectedLabels((prev) =>
      prev.includes(name) ? prev.filter((l) => l !== name) : [...prev, name]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || creating) return;

    const result = await createMutation.mutateAsync({
      title: title.trim(),
      body: body.trim() || undefined,
      labels: selectedLabels.length > 0 ? selectedLabels : undefined,
      milestone: selectedMilestone ?? undefined,
    });

    if (result?.number) {
      router.push(`/${owner}/${repo}/issues/${result.number}`);
    }
  };

  return (
    <div>
      <h1 className="text-xl font-bold text-[#e0e0ff] mb-6">New Issue</h1>

      <form onSubmit={handleSubmit}>
        <div className="flex gap-6 flex-col lg:flex-row">
          {/* Main form */}
          <div className="flex-1 min-w-0 flex flex-col gap-4">
            {/* Title */}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              className="w-full bg-[#16162a] border border-[#2a2a3a] rounded-lg px-4 py-3 text-sm text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#00f0ff]/40 transition-colors"
            />

            {/* Body */}
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Leave a comment"
              rows={12}
              className="w-full bg-[#16162a] border border-[#2a2a3a] rounded-lg px-4 py-3 text-sm text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#00f0ff]/40 resize-y transition-colors font-mono"
            />

            {error && (
              <div className="bg-[#ff2d95]/10 border border-[#ff2d95]/30 rounded-lg p-3 text-sm text-[#ff2d95]">
                {error?.message || "Failed to create issue"}
              </div>
            )}

            {/* Submit */}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating || !title.trim()}
                className="px-6 py-2.5 text-sm font-medium rounded-lg bg-[#39ff14]/10 border border-[#39ff14]/30 text-[#39ff14] hover:bg-[#39ff14]/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creating ? "Creating..." : "Submit new issue"}
              </button>
            </div>
          </div>

          {/* Sidebar */}
          <div className="w-full lg:w-[250px] flex-shrink-0">
            <div className="flex flex-col gap-5">
              {/* Label selector */}
              <div>
                <h3 className="text-xs uppercase tracking-wider text-[#8888aa] mb-2">
                  Labels
                </h3>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLabelDropdown(!showLabelDropdown);
                      setShowMilestoneDropdown(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg border border-[#2a2a3a] bg-[#16162a] text-[#8888aa] hover:border-[#00f0ff]/30 transition-colors"
                  >
                    <span>
                      {selectedLabels.length > 0
                        ? `${selectedLabels.length} selected`
                        : "Select labels"}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {showLabelDropdown && (
                    <div className="absolute top-full mt-1 left-0 right-0 bg-[#16162a] border border-[#2a2a3a] rounded-lg shadow-lg z-20 max-h-60 overflow-y-auto py-1">
                      {availableLabels.map((label) => (
                        <button
                          type="button"
                          key={label.name}
                          onClick={() => toggleLabel(label.name)}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-[#2a2a3a] transition-colors ${
                            selectedLabels.includes(label.name)
                              ? "bg-[#2a2a3a]/50"
                              : ""
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full flex-shrink-0"
                            style={{ backgroundColor: `#${label.color}` }}
                          />
                          <span className="text-[#e0e0ff] truncate">
                            {label.name}
                          </span>
                          {selectedLabels.includes(label.name) && (
                            <span className="ml-auto text-[#00f0ff]">
                              &#10003;
                            </span>
                          )}
                        </button>
                      ))}
                      {availableLabels.length === 0 && (
                        <div className="px-3 py-2 text-sm text-[#8888aa]">
                          No labels available
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Selected labels */}
                {selectedLabels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {selectedLabels.map((name) => {
                      const label = availableLabels.find(
                        (l) => l.name === name
                      );
                      return label ? (
                        <LabelBadge
                          key={name}
                          name={label.name}
                          color={label.color}
                        />
                      ) : null;
                    })}
                  </div>
                )}
              </div>

              {/* Milestone selector */}
              <div>
                <h3 className="text-xs uppercase tracking-wider text-[#8888aa] mb-2">
                  Milestone
                </h3>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMilestoneDropdown(!showMilestoneDropdown);
                      setShowLabelDropdown(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg border border-[#2a2a3a] bg-[#16162a] text-[#8888aa] hover:border-[#00f0ff]/30 transition-colors"
                  >
                    <span>
                      {selectedMilestone
                        ? availableMilestones.find(
                            (m) => m.number === selectedMilestone
                          )?.title || "Selected"
                        : "Select milestone"}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {showMilestoneDropdown && (
                    <div className="absolute top-full mt-1 left-0 right-0 bg-[#16162a] border border-[#2a2a3a] rounded-lg shadow-lg z-20 max-h-60 overflow-y-auto py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMilestone(undefined);
                          setShowMilestoneDropdown(false);
                        }}
                        className="w-full px-3 py-2 text-sm text-left text-[#8888aa] hover:bg-[#2a2a3a] transition-colors"
                      >
                        No milestone
                      </button>
                      {availableMilestones.map((milestone) => (
                        <button
                          type="button"
                          key={milestone.number}
                          onClick={() => {
                            setSelectedMilestone(milestone.number);
                            setShowMilestoneDropdown(false);
                          }}
                          className={`w-full px-3 py-2 text-sm text-left hover:bg-[#2a2a3a] transition-colors ${
                            selectedMilestone === milestone.number
                              ? "bg-[#2a2a3a]/50 text-[#00f0ff]"
                              : "text-[#e0e0ff]"
                          }`}
                        >
                          {milestone.title}
                        </button>
                      ))}
                      {availableMilestones.length === 0 && (
                        <div className="px-3 py-2 text-sm text-[#8888aa]">
                          No milestones available
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
