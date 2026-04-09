"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import {
  CollectionCard,
  type CollectionCardData,
} from "@/components/collections/collection-card";
import { CreateCollectionModal } from "@/components/collections/create-collection-modal";

export function CollectionsClient({ initialCollections }: { initialCollections: CollectionCardData[] }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [collections, setCollections] = useState<CollectionCardData[]>(initialCollections);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (data: {
    name: string;
    description: string;
    color: string;
    icon: string;
  }) => {
    setCreating(true);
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
    } catch (error: any) {
      console.error(error);
      alert(error.message || "Failed to create collection.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1
            className="text-3xl font-bold text-primary tracking-tight"
            style={{ textShadow: "0 0 12px oklch(from var(--primary) l c h / 0.4)" }}
          >
            Collections
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Organize repos into themed groups
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-destructive/15 border border-destructive/40 text-destructive text-sm font-semibold hover:bg-destructive/25 hover:shadow-[var(--glow)] transition-all duration-300"
        >
          <Plus className="w-4 h-4" />
          New Collection
        </button>
      </div>

      {/* Grid */}
      {collections.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 mb-4 rounded-full bg-card border border-destructive/20 flex items-center justify-center text-2xl">
            📁
          </div>
          <h3 className="text-foreground font-semibold text-lg mb-1">
            No collections yet
          </h3>
          <p className="text-muted-foreground text-sm max-w-xs">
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
