"use client";
import { useState, useEffect, useMemo, useId } from "react";
import { useWorkflows, useDispatchWorkflow } from "@/hooks/use-actions";
import YAML from "yaml";
import type { GitHubJson } from "@/generated/api-types";
import { fromGitHub } from "@/lib/github-json";

interface WorkflowInput {
  name: string;
  description?: string;
  required?: boolean;
  default?: string;
  type?: string;
  options?: string[];
}

export function DispatchDialog({ owner, repo, onClose }: { owner: string; repo: string; onClose: () => void }) {
  const { data: workflowsData } = useWorkflows(owner, repo);
  const dispatch = useDispatchWorkflow(owner, repo);
  const formId = useId();
  const [selectedWorkflow, setSelectedWorkflow] = useState("");
  const [ref, setRef] = useState("main");
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [workflowInputs, setWorkflowInputs] = useState<WorkflowInput[]>([]);

  const workflows = useMemo(
    () =>
      (workflowsData?.workflows ?? []).map((workflow) =>
        fromGitHub<{ id: number; name: string; path: string }>(workflow),
      ),
    [workflowsData],
  );

  // Parse workflow YAML for dispatch inputs when workflow changes
  useEffect(() => {
    if (!selectedWorkflow) return;
    const wf = workflows.find((w) => w.id === parseInt(selectedWorkflow));
    if (!wf) return;

    // Fetch workflow file content to parse inputs
    fetch(`/api/github/content?owner=${owner}&repo=${repo}&path=${encodeURIComponent(wf.path)}`)
      .then(res => (res.ok ? (res.json() as Promise<GitHubJson>) : null))
      .then(answer => {
        const data = answer === null ? null : fromGitHub<{ content?: string }>(answer);
        if (!data?.content) return;
        try {
          const content = atob(data.content);
          const parsed = YAML.parse(content);
          const dispatchInputs = parsed?.on?.workflow_dispatch?.inputs || {};
          const inputList: WorkflowInput[] = Object.entries(dispatchInputs).map(
            ([name, config]: [string, unknown]) => ({
              name,
              ...(config as Record<string, unknown>),
            })
          );
          setWorkflowInputs(inputList);
          // Set defaults
          const defaults: Record<string, string> = {};
          inputList.forEach(i => { if (i.default) defaults[i.name] = i.default; });
          setInputs(defaults);
        } catch { setWorkflowInputs([]); }
      })
      .catch(() => setWorkflowInputs([]));
  }, [selectedWorkflow, owner, repo, workflows]);

  const selectWorkflow = (id: string) => {
    setSelectedWorkflow(id);
    // The inputs belong to the workflow that was selected before.
    setWorkflowInputs([]);
    setInputs({});
  };

  const handleSubmit = () => {
    dispatch.mutate(
      { workflow_id: selectedWorkflow, ref, inputs },
      { onSuccess: onClose }
    );
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-900 border border-gray-700 rounded-lg p-6 w-full max-w-md">
        <h3 className="text-lg font-semibold text-white mb-4">Run Workflow</h3>

        <div className="space-y-4">
          <div>
            <label htmlFor={`${formId}-workflow`} className="block text-sm text-gray-300 mb-1">Workflow</label>
            <select id={`${formId}-workflow`}
              value={selectedWorkflow}
              onChange={(e) => selectWorkflow(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
            >
              <option value="">Select workflow...</option>
              {workflows.map((wf) => (
                <option key={wf.id} value={wf.id}>{wf.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={`${formId}-branch`} className="block text-sm text-gray-300 mb-1">Branch</label>
            <input id={`${formId}-branch`}
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
            />
          </div>

          {workflowInputs.map(input => (
            <div key={input.name}>
              <label htmlFor={`${formId}-input-${input.name}`} className="block text-sm text-gray-300 mb-1">
                {input.name} {input.required && <span className="text-red-400">*</span>}
              </label>
              {input.description && (
                <p className="text-xs text-gray-500 mb-1">{input.description}</p>
              )}
              {input.type === "choice" && input.options ? (
                <select
                  id={`${formId}-input-${input.name}`}
                  value={inputs[input.name] || ""}
                  onChange={(e) => setInputs({ ...inputs, [input.name]: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                >
                  {input.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              ) : input.type === "boolean" ? (
                <input
                  id={`${formId}-input-${input.name}`}
                  type="checkbox"
                  checked={inputs[input.name] === "true"}
                  onChange={(e) => setInputs({ ...inputs, [input.name]: e.target.checked.toString() })}
                  className="rounded bg-gray-800 border-gray-600"
                />
              ) : (
                <input
                  id={`${formId}-input-${input.name}`}
                  value={inputs[input.name] || ""}
                  onChange={(e) => setInputs({ ...inputs, [input.name]: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                />
              )}
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button onClick={onClose} className="px-4 py-2 text-gray-400 hover:text-white">
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!selectedWorkflow || !ref || dispatch.isPending}
            className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-md disabled:opacity-50"
          >
            {dispatch.isPending ? "Dispatching..." : "Run workflow"}
          </button>
        </div>
      </div>
    </div>
  );
}
