"use client";
import { useState } from "react";
import { useVariables, useCreateVariable, useUpdateVariable, useDeleteVariable } from "@/hooks/use-actions";
import { Trash2, Plus, Pencil } from "lucide-react";
import { fromGitHub } from "@/lib/github-json";

export function VariablesManager({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading } = useVariables(owner, repo);
  const createVariable = useCreateVariable(owner, repo);
  const updateVariable = useUpdateVariable(owner, repo);
  const deleteVariable = useDeleteVariable(owner, repo);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  const variables = (data?.variables ?? []).map((variable) =>
    fromGitHub<{ name: string; value: string; updated_at: string }>(variable),
  );
  const restricted = Boolean(data?.restricted);

  const handleCreate = () => {
    createVariable.mutate({ name, value }, {
      onSuccess: () => { setName(""); setValue(""); setShowForm(false); },
    });
  };

  const handleUpdate = (varName: string) => {
    updateVariable.mutate({ name: varName, value: editValue }, {
      onSuccess: () => setEditingName(null),
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between p-4 border-b border-gray-800">
        <h3 className="text-sm font-medium text-gray-400">Repository Variables</h3>
        {!restricted && (
          <button onClick={() => setShowForm(!showForm)} className="text-sm text-blue-400 hover:text-blue-300">
            <Plus className="w-4 h-4 inline mr-1" />New variable
          </button>
        )}
      </div>
      {showForm && (
        <div className="p-4 bg-gray-800/30 border-b border-gray-800 space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="VARIABLE_NAME"
            className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white" />
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Variable value"
            className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white" />
          <button onClick={handleCreate} disabled={!name || createVariable.isPending}
            className="px-3 py-1.5 bg-green-600 text-white rounded text-sm disabled:opacity-50">
            {createVariable.isPending ? "Saving..." : "Add variable"}
          </button>
        </div>
      )}
      {isLoading ? <div className="p-4 text-gray-400">Loading...</div> : (
        <div className="divide-y divide-gray-800">
          {variables.map((v) => (
            <div key={v.name} className="flex items-center justify-between px-4 py-3">
              <div className="flex-1">
                <span className="text-white font-mono text-sm">{v.name}</span>
                {editingName === v.name ? (
                  <div className="flex gap-2 mt-1">
                    <input value={editValue} onChange={(e) => setEditValue(e.target.value)}
                      className="flex-1 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm text-white" />
                    <button onClick={() => handleUpdate(v.name)}
                      className="text-sm text-green-400 hover:text-green-300">Save</button>
                    <button onClick={() => setEditingName(null)}
                      className="text-sm text-gray-400">Cancel</button>
                  </div>
                ) : (
                  <span className="text-sm text-gray-400 ml-2">{v.value}</span>
                )}
              </div>
              <div className="flex gap-2">
                <button onClick={() => { setEditingName(v.name); setEditValue(v.value); }}
                  className="text-gray-500 hover:text-blue-400"><Pencil className="w-4 h-4" /></button>
                <button onClick={() => deleteVariable.mutate(v.name)}
                  className="text-gray-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
          {variables.length === 0 && (
            <div className="p-4 text-gray-500 text-sm">
              {restricted
                ? "Admin access required to view or manage repository variables"
                : "No variables configured"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
