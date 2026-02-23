"use client";

import { TagBadge } from "@/components/tags/tag-badge";

// Mock data for development
const MOCK_TAGS = [
  { id: "t1", name: "framework", color: "#00f0ff", repoCount: 5 },
  { id: "t2", name: "react", color: "#ff2d95", repoCount: 8 },
  { id: "t3", name: "language", color: "#b44dff", repoCount: 3 },
  { id: "t4", name: "orm", color: "#39ff14", repoCount: 4 },
  { id: "t5", name: "css", color: "#ff6e27", repoCount: 2 },
  { id: "t6", name: "runtime", color: "#00f0ff", repoCount: 3 },
  { id: "t7", name: "validation", color: "#ff2d95", repoCount: 1 },
  { id: "t8", name: "ui", color: "#b44dff", repoCount: 6 },
  { id: "t9", name: "testing", color: "#39ff14", repoCount: 2 },
  { id: "t10", name: "cli", color: "#f0ff00", repoCount: 4 },
  { id: "t11", name: "devtools", color: "#dea584", repoCount: 3 },
  { id: "t12", name: "api", color: "#00f0ff", repoCount: 5 },
  { id: "t13", name: "security", color: "#ff2d95", repoCount: 2 },
  { id: "t14", name: "database", color: "#b44dff", repoCount: 7 },
  { id: "t15", name: "machine-learning", color: "#39ff14", repoCount: 3 },
];

export default function TagsPage() {
  // Sort by repo count descending
  const sortedTags = [...MOCK_TAGS].sort(
    (a, b) => b.repoCount - a.repoCount
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h1
          className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
          style={{ textShadow: "0 0 20px rgba(180, 77, 255, 0.3)" }}
        >
          Tags
        </h1>
        <p className="text-sm text-[#8888aa] mt-1">
          All tags across your repositories ({MOCK_TAGS.length} total)
        </p>
      </div>

      {/* Tags list */}
      <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl p-6">
        <div className="flex flex-wrap gap-3">
          {sortedTags.map((tag) => (
            <TagBadge
              key={tag.id}
              name={tag.name}
              color={tag.color}
              count={tag.repoCount}
              size="md"
            />
          ))}
        </div>
      </div>

      {/* Tags table for more detail */}
      <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#ff2d95]/10">
              <th className="text-left px-5 py-3 text-[#8888aa] font-medium text-xs uppercase tracking-wider">
                Tag
              </th>
              <th className="text-left px-5 py-3 text-[#8888aa] font-medium text-xs uppercase tracking-wider">
                Color
              </th>
              <th className="text-right px-5 py-3 text-[#8888aa] font-medium text-xs uppercase tracking-wider">
                Repos
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedTags.map((tag) => (
              <tr
                key={tag.id}
                className="border-b border-[#ff2d95]/5 hover:bg-[#e0e0ff]/[0.02] transition-colors"
              >
                <td className="px-5 py-3">
                  <TagBadge name={tag.name} color={tag.color} />
                </td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: tag.color }}
                    />
                    <span className="font-mono text-xs text-[#8888aa]">
                      {tag.color}
                    </span>
                  </div>
                </td>
                <td className="px-5 py-3 text-right">
                  <span className="text-[#e0e0ff] font-semibold">
                    {tag.repoCount}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
