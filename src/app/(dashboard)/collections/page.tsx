"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import {
  CollectionCard,
  type CollectionCardData,
} from "@/components/collections/collection-card";
import { CreateCollectionModal } from "@/components/collections/create-collection-modal";

// Mock data for development
const MOCK_COLLECTIONS: CollectionCardData[] = [
  {
    id: "c1",
    name: "Frontend Frameworks",
    description: "React, Vue, Svelte, and other UI frameworks worth tracking.",
    icon: "🎨",
    color: "#00f0ff",
    repoCount: 12,
  },
  {
    id: "c2",
    name: "DevOps Tools",
    description: "CI/CD, containers, monitoring, and infrastructure as code.",
    icon: "🔧",
    color: "#ff2d95",
    repoCount: 8,
  },
  {
    id: "c3",
    name: "Rust Ecosystem",
    description: "Interesting Rust crates, tools, and learning resources.",
    icon: "🚀",
    color: "#dea584",
    repoCount: 15,
  },
  {
    id: "c4",
    name: "Machine Learning",
    description: "ML frameworks, model libraries, and data science tools.",
    icon: "🧪",
    color: "#b44dff",
    repoCount: 6,
  },
  {
    id: "c5",
    name: "Security & Auth",
    description: "Authentication libraries, security scanning, and crypto.",
    icon: "🛡️",
    color: "#39ff14",
    repoCount: 4,
  },
  {
    id: "c6",
    name: "Databases & ORMs",
    description: "Database engines, ORMs, query builders, and migration tools.",
    icon: "📚",
    color: "#ff6e27",
    repoCount: 9,
  },
];

export default function CollectionsPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [collections, setCollections] =
    useState<CollectionCardData[]>(MOCK_COLLECTIONS);

  const handleCreate = (data: {
    name: string;
    description: string;
    color: string;
    icon: string;
  }) => {
    const newCollection: CollectionCardData = {
      id: `c${Date.now()}`,
      name: data.name,
      description: data.description || null,
      icon: data.icon || null,
      color: data.color,
      repoCount: 0,
    };
    setCollections((prev) => [newCollection, ...prev]);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1
            className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
            style={{ textShadow: "0 0 20px rgba(0, 240, 255, 0.3)" }}
          >
            Collections
          </h1>
          <p className="text-sm text-[#8888aa] mt-1">
            Organize repos into themed groups
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#ff2d95]/15 border border-[#ff2d95]/40 text-[#ff2d95] text-sm font-semibold hover:bg-[#ff2d95]/25 hover:shadow-[0_0_20px_rgba(255,45,149,0.3)] transition-all duration-300"
        >
          <Plus className="w-4 h-4" />
          New Collection
        </button>
      </div>

      {/* Grid */}
      {collections.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 mb-4 rounded-full bg-[#16162a] border border-[#ff2d95]/20 flex items-center justify-center text-2xl">
            📁
          </div>
          <h3 className="text-[#e0e0ff] font-semibold text-lg mb-1">
            No collections yet
          </h3>
          <p className="text-[#8888aa] text-sm max-w-xs">
            Create a collection to start organizing your repositories.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {collections.map((col) => (
            <CollectionCard key={col.id} collection={col} />
          ))}
        </div>
      )}

      {/* Modal */}
      <CreateCollectionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleCreate}
      />
    </div>
  );
}
