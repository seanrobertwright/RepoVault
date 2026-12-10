"use client";

import { Link } from "@/shell/link";
import { FolderOpen } from "lucide-react";

export interface CollectionCardData {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string;
  repoCount: number;
}

export function CollectionCard({
  collection,
}: {
  collection: CollectionCardData;
}) {
  return (
    <Link href={`/collections/${collection.id}`} className="block group">
      <div
        className="h-full bg-card neon-card p-5 flex flex-col gap-3"
      >
        {/* Icon + name */}
        <div className="flex items-center gap-3">
          <div
            className="flex items-center justify-center w-10 h-10 rounded-lg shrink-0"
            style={{ backgroundColor: `${collection.color}20` }}
          >
            {collection.icon ? (
              <span className="text-lg">{collection.icon}</span>
            ) : (
              <FolderOpen
                className="w-5 h-5"
                style={{
                  color: collection.color,
                  filter: `drop-shadow(0 0 4px ${collection.color}80)`,
                }}
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-foreground font-semibold text-base truncate group-hover:text-primary transition-colors">
              {collection.name}
            </h3>
            <p className="text-xs text-muted-foreground">
              {collection.repoCount}{" "}
              {collection.repoCount === 1 ? "repo" : "repos"}
            </p>
          </div>
        </div>

        {/* Description */}
        {collection.description && (
          <p className="text-sm text-muted-foreground line-clamp-2">
            {collection.description}
          </p>
        )}

        {/* Bottom accent line */}
        <div
          className="mt-auto h-0.5 rounded-full bg-primary/30 group-hover:bg-primary/60 transition-all"
        />
      </div>
    </Link>
  );
}
