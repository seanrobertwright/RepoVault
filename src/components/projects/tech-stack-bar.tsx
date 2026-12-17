"use client";

interface RepoWithTech {
  language?: string | null;
  topics?: string | null;
}

interface TechStackBarProps {
  repos: RepoWithTech[];
  maxItems?: number;
}

export function TechStackBar({ repos, maxItems = 10 }: TechStackBarProps) {
  // Collect language frequencies
  const langCounts = new Map<string, number>();
  const allTopics = new Set<string>();

  for (const repo of repos) {
    if (repo.language) {
      langCounts.set(repo.language, (langCounts.get(repo.language) ?? 0) + 1);
    }
    // Parse topics (stored as JSON string or comma-separated)
    if (repo.topics) {
      try {
        const parsed = JSON.parse(repo.topics);
        if (Array.isArray(parsed)) {
          for (const t of parsed) {
            if (typeof t === "string" && t.trim()) {
              allTopics.add(t.trim());
            }
          }
        }
      } catch {
        // Try comma-separated fallback
        for (const t of repo.topics.split(",")) {
          if (t.trim()) allTopics.add(t.trim());
        }
      }
    }
  }

  // Sort languages by frequency (descending)
  const sortedLangs = Array.from(langCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([lang]) => lang);

  // Filter topics that aren't already represented by a language
  const langSet = new Set(sortedLangs.map((l) => l.toLowerCase()));
  const uniqueTopics = Array.from(allTopics).filter(
    (t) => !langSet.has(t.toLowerCase())
  );

  const combined = [...sortedLangs, ...uniqueTopics];

  if (combined.length === 0) {
    return (
      <p className="text-sm text-muted-foreground italic">No tech stack detected</p>
    );
  }

  const visible = combined.slice(0, maxItems);
  const overflow = combined.length - maxItems;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {visible.map((item) => (
        <span
          key={item}
          className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-card text-muted-foreground border border-border"
        >
          {item}
        </span>
      ))}
      {overflow > 0 && (
        <span className="text-xs text-muted-foreground">+{overflow} more</span>
      )}
    </div>
  );
}
