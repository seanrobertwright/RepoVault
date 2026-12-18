"use client";
import { useState } from "react";
import { useSecrets, useCreateSecret, useDeleteSecret } from "@/hooks/use-actions";
import { Trash2, Plus } from "lucide-react";
import { fromGitHub } from "@/lib/github-json";

export function SecretsManager({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading } = useSecrets(owner, repo);
  const createSecret = useCreateSecret(owner, repo);
  const deleteSecret = useDeleteSecret(owner, repo);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");

  const secrets = (data?.secrets ?? []).map((secret) =>
    fromGitHub<{ name: string; updated_at: string }>(secret),
  );
  const restricted = Boolean(data?.restricted);

  const handleCreate = () => {
    createSecret.mutate({ name, value }, {
      onSuccess: () => { setName(""); setValue(""); setShowForm(false); },
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between p-4 border-b border-gray-800">
        <h3 className="text-sm font-medium text-gray-400">Repository Secrets</h3>
        {!restricted && (
          <button onClick={() => setShowForm(!showForm)} className="text-sm text-blue-400 hover:text-blue-300">
            <Plus className="w-4 h-4 inline mr-1" />New secret
          </button>
        )}
      </div>
      {showForm && (
        <div className="p-4 bg-gray-800/30 border-b border-gray-800 space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="SECRET_NAME"
            className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white" />
          <input type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Secret value"
            className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white" />
          <button onClick={handleCreate} disabled={!name || !value || createSecret.isPending}
            className="px-3 py-1.5 bg-green-600 text-white rounded text-sm disabled:opacity-50">
            {createSecret.isPending ? "Saving..." : "Add secret"}
          </button>
        </div>
      )}
      {isLoading ? <div className="p-4 text-gray-400">Loading...</div> : (
        <div className="divide-y divide-gray-800">
          {secrets.map((s) => (
            <div key={s.name} className="flex items-center justify-between px-4 py-3">
              <div>
                <span className="text-white font-mono text-sm">{s.name}</span>
                <span className="text-xs text-gray-500 ml-2">Updated {new Date(s.updated_at).toLocaleDateString()}</span>
              </div>
              <button onClick={() => deleteSecret.mutate(s.name)}
                className="text-gray-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          {secrets.length === 0 && (
            <div className="p-4 text-gray-500 text-sm">
              {restricted
                ? "Admin access required to view or manage repository secrets"
                : "No secrets configured"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
