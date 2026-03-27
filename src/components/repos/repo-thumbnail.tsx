"use client";

import { useState, useEffect } from "react";

interface RepoThumbnailProps {
  repoId: string;
  isHovered: boolean;
}

export function RepoThumbnail({ repoId, isHovered }: RepoThumbnailProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [hasFetched, setHasFetched] = useState(false);

  useEffect(() => {
    if (!isHovered || hasFetched) return;
    setHasFetched(true);
    // Skip fetch for non-database IDs (e.g. "github:owner/repo" from trending/scout)
    if (repoId.includes(":") || repoId.includes("/")) return;

    const controller = new AbortController();
    fetch(`/api/repos/${repoId}/thumbnail`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch thumbnail");
        return res.json();
      })
      .then((data) => {
        if (data.url) setImageUrl(data.url);
      })
      .catch((err) => {
        if (err.name !== "AbortError") console.error("Error loading thumbnail:", err);
      });

    return () => controller.abort();
  }, [isHovered, hasFetched, repoId]);

  if (!imageUrl) return null;

  return (
    <div className="absolute inset-0 z-0 transition-all duration-500 ease-out opacity-0 group-hover:opacity-20 scale-105 group-hover:scale-100 bg-background">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl}
        alt="Repository preview"
        className="w-full h-full object-cover object-center"
        loading="lazy"
      />
      {/* Dark overlay to ensure text remains readable */}
      <div className="absolute inset-0 bg-gradient-to-t from-card via-card/80 to-transparent mix-blend-multiply" />
    </div>
  );
}
