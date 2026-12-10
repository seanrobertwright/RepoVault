"use client";

import { useState } from "react";
import { Plus, FolderPlus } from "lucide-react";
import {
  CollectionCard,
  type CollectionCardData,
} from "@/components/collections/collection-card";
import { CreateCollectionModal } from "@/components/collections/create-collection-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { errorMessage } from "@/lib/errors";

/** The props of the collection list, which `GET /api/pages/collections` returns. */
export interface CollectionsPageData {
  initialCollections: CollectionCardData[];
}

export function CollectionsClient({ initialCollections }: CollectionsPageData) {
  const [modalOpen, setModalOpen] = useState(false);
  const [collections, setCollections] = useState<CollectionCardData[]>(initialCollections);

  const handleCreate = async (data: {
    name: string;
    description: string;
    color: string;
    icon: string;
  }) => {
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Failed to create collection");
      }

      const newCollection = await res.json();
      
      setCollections((prev) => [
        {
          ...newCollection,
          repoCount: 0,
        },
        ...prev,
      ]);
      window.dispatchEvent(new Event("collections-changed"));
      setModalOpen(false);
    } catch (error) {
      console.error(error);
      alert(errorMessage(error, "Failed to create collection."));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground tracking-tight">
            Collections
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Organize repos into themed groups
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/15 border border-primary/40 text-primary text-sm font-semibold hover:bg-primary/25 hover:shadow-[var(--glow)] transition-all duration-300"
        >
          <Plus className="w-4 h-4" />
          New Collection
        </button>
      </div>

      {/* Grid */}
      {collections.length === 0 ? (
        <EmptyState
          icon={FolderPlus}
          title="No collections yet"
          description="Group related repos into themed collections to keep your work organized."
          primaryAction={{
            label: "New Collection",
            onClick: () => setModalOpen(true),
          }}
        />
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
