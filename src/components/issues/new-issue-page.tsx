"use client";

import { useState } from "react";
import { useRouter } from "@/shell/navigation";
import { useCreateIssue, useLabels, useMilestones } from "@/hooks/use-issues";
import { LabelBadge } from "@/components/issues/label-badge";
import { ChevronDown } from "lucide-react";

export function NewIssuePage({
  owner,
  repo,
}: {
  owner: string;
  repo: string;
}) {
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
      <h1 className="text-xl font-bold text-foreground mb-6">New Issue</h1>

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
              aria-label="Title"
              className="w-full bg-card border border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/40 transition-colors"
            />

            {/* Body */}
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Leave a comment"
              aria-label="Description"
              rows={12}
              className="w-full bg-card border border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/40 resize-y transition-colors font-mono"
            />

            {error && (
              <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 text-sm text-destructive">
                {error?.message || "Failed to create issue"}
              </div>
            )}

            {/* Submit */}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating || !title.trim()}
                className="px-6 py-2.5 text-sm font-medium rounded-lg bg-chart-5/10 border border-chart-5/30 text-chart-5 hover:bg-chart-5/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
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
                <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                  Labels
                </h3>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLabelDropdown(!showLabelDropdown);
                      setShowMilestoneDropdown(false);
                    }}
                    aria-expanded={showLabelDropdown}
                    className="w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg border border-border bg-card text-muted-foreground hover:border-primary/30 transition-colors"
                  >
                    <span>
                      {selectedLabels.length > 0
                        ? `${selectedLabels.length} selected`
                        : "Select labels"}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {showLabelDropdown && (
                    <div className="absolute top-full mt-1 left-0 right-0 bg-card border border-border rounded-lg shadow-lg z-20 max-h-60 overflow-y-auto py-1">
                      {availableLabels.map((label) => (
                        <button
                          type="button"
                          key={label.name}
                          onClick={() => toggleLabel(label.name)}
                          aria-pressed={selectedLabels.includes(label.name)}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-muted transition-colors ${
                            selectedLabels.includes(label.name)
                              ? "bg-muted/50"
                              : ""
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full flex-shrink-0"
                            style={{ backgroundColor: `#${label.color}` }}
                          />
                          <span className="text-foreground truncate">
                            {label.name}
                          </span>
                          {selectedLabels.includes(label.name) && (
                            <span aria-hidden="true" className="ml-auto text-primary">
                              &#10003;
                            </span>
                          )}
                        </button>
                      ))}
                      {availableLabels.length === 0 && (
                        <div className="px-3 py-2 text-sm text-muted-foreground">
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
                <h3 className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
                  Milestone
                </h3>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMilestoneDropdown(!showMilestoneDropdown);
                      setShowLabelDropdown(false);
                    }}
                    aria-expanded={showMilestoneDropdown}
                    className="w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg border border-border bg-card text-muted-foreground hover:border-primary/30 transition-colors"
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
                    <div className="absolute top-full mt-1 left-0 right-0 bg-card border border-border rounded-lg shadow-lg z-20 max-h-60 overflow-y-auto py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMilestone(undefined);
                          setShowMilestoneDropdown(false);
                        }}
                        className="w-full px-3 py-2 text-sm text-left text-muted-foreground hover:bg-muted transition-colors"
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
                          aria-pressed={selectedMilestone === milestone.number}
                          className={`w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors ${
                            selectedMilestone === milestone.number
                              ? "bg-muted/50 text-primary"
                              : "text-foreground"
                          }`}
                        >
                          {milestone.title}
                        </button>
                      ))}
                      {availableMilestones.length === 0 && (
                        <div className="px-3 py-2 text-sm text-muted-foreground">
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
