"use client";

import Link from "next/link";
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
        className="h-full bg-[#16162a] border rounded-xl p-5 transition-all duration-300 hover:shadow-[0_0_20px_rgba(0,240,255,0.4)] flex flex-col gap-3"
        style={{
          borderColor: `${collection.color}33`,
        }}
      >
        {/* Icon + name */}
        <div className="flex items-center gap-3">
          <div
            className="flex items-center justify-center w-10 h-10 rounded-lg shrink-0"
            style={{ backgroundColor: `${collection.color}15` }}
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
            <h3 className="text-[#e0e0ff] font-semibold text-base truncate group-hover:text-[#00f0ff] transition-colors">
              {collection.name}
            </h3>
            <p className="text-xs text-[#8888aa]">
              {collection.repoCount}{" "}
              {collection.repoCount === 1 ? "repo" : "repos"}
            </p>
          </div>
        </div>

        {/* Description */}
        {collection.description && (
          <p className="text-sm text-[#8888aa] line-clamp-2">
            {collection.description}
          </p>
        )}

        {/* Bottom accent line */}
        <div
          className="mt-auto h-0.5 rounded-full opacity-30 group-hover:opacity-60 transition-opacity"
          style={{ backgroundColor: collection.color }}
        />
      </div>
    </Link>
  );
}
