"use client";

import { useState, useCallback, FormEvent, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  useSearchRepos,
  useSearchIssues,
  useSearchPRs,
  useSearchUsers,
  useSearchVault,
} from "@/hooks/use-search";
import Link from "next/link";

type Tab = "vault" | "repositories" | "issues" | "prs" | "users";

const TABS: { key: Tab; label: string }[] = [
  { key: "vault", label: "Your Vault" },
  { key: "repositories", label: "Repositories" },
  { key: "issues", label: "Issues" },
  { key: "prs", label: "Pull Requests" },
  { key: "users", label: "Users" },
];

function SearchContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialQuery = searchParams.get("q") || "";

  const [inputValue, setInputValue] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<Tab>("vault");
  const [page, setPage] = useState(1);

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed) return;
      setQuery(trimmed);
      setPage(1);
      router.replace(`/search?q=${encodeURIComponent(trimmed)}`);
    },
    [inputValue, router]
  );

  const handleTabChange = useCallback((tab: Tab) => {
    setActiveTab(tab);
    setPage(1);
  }, []);

  return (
    <div className="min-h-screen p-6 md:p-8">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <h1 className="text-2xl font-bold text-[#e0e0ff] mb-6">
          Search
        </h1>

        {/* Search Form */}
        <form onSubmit={handleSubmit} className="mb-6">
          <div className="flex gap-3">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Search repositories, issues, pull requests, users..."
              className="flex-1 px-4 py-3 rounded-lg bg-[#16162a] border border-[#2a2a3a] text-[#e0e0ff] placeholder-[#8888aa] focus:outline-none focus:border-[#00f0ff] focus:ring-1 focus:ring-[#00f0ff] transition-colors"
            />
            <button
              type="submit"
              className="px-6 py-3 rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] font-medium hover:bg-[#00f0ff]/20 transition-colors"
            >
              Search
            </button>
          </div>
        </form>

        {/* Tab Bar */}
        <div className="flex gap-1 mb-6 border-b border-[#2a2a3a]">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => handleTabChange(tab.key)}
              className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === tab.key
                  ? "text-[#00f0ff] border-[#00f0ff]"
                  : "text-[#8888aa] border-transparent hover:text-[#e0e0ff] hover:border-[#8888aa]/30"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Results */}
        {query ? (
          <SearchResults
            query={query}
            activeTab={activeTab}
            page={page}
            onPageChange={setPage}
          />
        ) : (
          <div className="text-center py-20 text-[#8888aa]">
            <p className="text-lg">Enter a search query to get started</p>
          </div>
        )}
      </div>
    </div>
  );
}

export function SearchClient() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen p-6 md:p-8">
          <div className="max-w-5xl mx-auto">
            <h1 className="text-2xl font-bold text-[#e0e0ff] mb-6">
              Search
            </h1>
            <SkeletonList />
          </div>
        </div>
      }
    >
      <SearchContent />
    </Suspense>
  );
}

function SearchResults({
  query,
  activeTab,
  page,
  onPageChange,
}: {
  query: string;
  activeTab: Tab;
  page: number;
  onPageChange: (p: number) => void;
}) {
  const vault = useSearchVault({ query, page, perPage: 20 });
  const repos = useSearchRepos({ query, page, perPage: 20 });
  const issues = useSearchIssues({ query, page, perPage: 20 });
  const prs = useSearchPRs({ query, page, perPage: 20 });
  const users = useSearchUsers({ query, page, perPage: 20 });

  // Vault tab has its own rendering
  if (activeTab === "vault") {
    return (
      <VaultResults
        vault={vault}
        query={query}
        page={page}
        onPageChange={onPageChange}
        onSwitchTab={() => onPageChange(1)}
      />
    );
  }

  const results =
    activeTab === "repositories"
      ? repos
      : activeTab === "issues"
        ? issues
        : activeTab === "prs"
          ? prs
          : users;

  if (results.isLoading) return <SkeletonList />;

  if (results.isError) {
    return (
      <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-6 text-center">
        <p className="text-red-400 font-medium">Search failed</p>
        <p className="text-[#8888aa] text-sm mt-1">
          {(results.error as Error)?.message || "An unexpected error occurred"}
        </p>
      </div>
    );
  }

  const data = results.data;
  if (!data) return null;

  const totalCount: number = data.totalCount ?? 0;
  const items: Record<string, unknown>[] = data.items ?? [];
  const totalPages = Math.min(Math.ceil(totalCount / 20), 50); // GitHub caps at 1000 results

  return (
    <div>
      {/* Result count */}
      <p className="text-sm text-[#8888aa] mb-4">
        {totalCount.toLocaleString()} result{totalCount !== 1 ? "s" : ""} found
      </p>

      {/* 1000 limit warning */}
      {totalCount > 1000 && (
        <div className="rounded-lg border border-[#ff2d95]/30 bg-[#ff2d95]/5 px-4 py-3 mb-4 text-sm text-[#ff2d95]">
          GitHub limits search results to the first 1,000 items. Try refining
          your query for more precise results.
        </div>
      )}

      {/* Items */}
      {items.length === 0 ? (
        <div className="text-center py-12 text-[#8888aa]">
          No results found for this tab.
        </div>
      ) : (
        <div className="space-y-3">
          {activeTab === "repositories" &&
            items.map((item) => <RepoCard key={String(item.id)} item={item} />)}
          {(activeTab === "issues" || activeTab === "prs") &&
            items.map((item) => (
              <IssueCard key={String(item.id)} item={item} />
            ))}
          {activeTab === "users" &&
            items.map((item) => <UserCard key={String(item.id)} item={item} />)}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 mt-8">
          <button
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="px-4 py-2 rounded-lg bg-[#16162a] border border-[#2a2a3a] text-[#e0e0ff] text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#00f0ff]/30 transition-colors"
          >
            Previous
          </button>
          <span className="text-sm text-[#8888aa]">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            className="px-4 py-2 rounded-lg bg-[#16162a] border border-[#2a2a3a] text-[#e0e0ff] text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#00f0ff]/30 transition-colors"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

function VaultResults({
  vault,
  query,
  page,
  onPageChange,
  onSwitchTab,
}: {
  vault: ReturnType<typeof useSearchVault>;
  query: string;
  page: number;
  onPageChange: (p: number) => void;
  onSwitchTab: () => void;
}) {
  if (vault.isLoading) return <SkeletonList />;

  if (vault.isError) {
    return (
      <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-6 text-center">
        <p className="text-red-400 font-medium">Vault search failed</p>
      </div>
    );
  }

  const data = vault.data;
  const items: Record<string, unknown>[] = data?.repos ?? data?.items ?? [];
  const total: number = data?.total ?? items.length;
  const totalPages = Math.ceil(total / 20);

  if (items.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-[#8888aa] text-lg mb-2">
          No vault results for &ldquo;{query}&rdquo;
        </p>
        <p className="text-[#555570] text-sm">
          Try the <span className="text-[#00f0ff]">Repositories</span> tab to search all of GitHub.
        </p>
      </div>
    );
  }

  return (
    <div>
      <p className="text-sm text-[#8888aa] mb-4">
        {total} result{total !== 1 ? "s" : ""} in your vault
      </p>

      <div className="space-y-3">
        {items.map((item) => (
          <Link
            key={String(item.id)}
            href={`/${String(item.fullName || item.full_name || `${item.owner}/${item.name}`)}`}
            className="block rounded-lg border border-[#2a2a3a] bg-[#12121f] p-4 hover:border-[#00f0ff]/30 transition-colors"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h3 className="text-[#00f0ff] font-medium truncate">
                  {String(item.fullName || item.full_name || `${item.owner}/${item.name}`)}
                </h3>
                {item.description ? (
                  <p className="text-sm text-[#8888aa] mt-1 line-clamp-2">
                    {String(item.description)}
                  </p>
                ) : null}
                <div className="flex items-center gap-4 mt-2 text-xs text-[#8888aa]">
                  {item.language ? <span>{String(item.language)}</span> : null}
                  {(item.stargazersCount || item.stargazers_count) ? (
                    <span>
                      {Number(item.stargazersCount || item.stargazers_count).toLocaleString()} stars
                    </span>
                  ) : null}
                  <span className="text-[#b44dff]">In your vault</span>
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 mt-8">
          <button
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="px-4 py-2 rounded-lg bg-[#16162a] border border-[#2a2a3a] text-[#e0e0ff] text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#00f0ff]/30 transition-colors"
          >
            Previous
          </button>
          <span className="text-sm text-[#8888aa]">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            className="px-4 py-2 rounded-lg bg-[#16162a] border border-[#2a2a3a] text-[#e0e0ff] text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#00f0ff]/30 transition-colors"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

function RepoCard({ item }: { item: Record<string, unknown> }) {
  const owner = item.owner as Record<string, unknown> | undefined;
  return (
    <a
      href={String(item.html_url)}
      target="_blank"
      rel="noopener noreferrer"
      className="block rounded-lg border border-[#2a2a3a] bg-[#12121f] p-4 hover:border-[#00f0ff]/30 transition-colors"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-[#00f0ff] font-medium truncate">
            {String(item.full_name)}
          </h3>
          {item.description ? (
            <p className="text-sm text-[#8888aa] mt-1 line-clamp-2">
              {String(item.description)}
            </p>
          ) : null}
          <div className="flex items-center gap-4 mt-2 text-xs text-[#8888aa]">
            {item.language ? <span>{String(item.language)}</span> : null}
            <span>
              {Number(item.stargazers_count).toLocaleString()} stars
            </span>
            <span>{Number(item.forks_count).toLocaleString()} forks</span>
          </div>
        </div>
        {owner?.avatar_url ? (
          <img
            src={String(owner.avatar_url)}
            alt=""
            className="w-8 h-8 rounded-full flex-shrink-0"
          />
        ) : null}
      </div>
    </a>
  );
}

function IssueCard({ item }: { item: Record<string, unknown> }) {
  const isPR = !!item.pull_request;
  return (
    <a
      href={String(item.html_url)}
      target="_blank"
      rel="noopener noreferrer"
      className="block rounded-lg border border-[#2a2a3a] bg-[#12121f] p-4 hover:border-[#00f0ff]/30 transition-colors"
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 text-xs font-medium px-2 py-0.5 rounded-full ${
            item.state === "open"
              ? "bg-green-500/10 text-green-400"
              : "bg-purple-500/10 text-purple-400"
          }`}
        >
          {String(item.state)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[#e0e0ff] font-medium">
            {String(item.title)}
          </h3>
          <p className="text-xs text-[#8888aa] mt-1">
            {isPR ? "PR" : "Issue"} #{String(item.number)} in{" "}
            {extractRepoName(String(item.html_url))}
          </p>
        </div>
      </div>
    </a>
  );
}

function UserCard({ item }: { item: Record<string, unknown> }) {
  return (
    <a
      href={String(item.html_url)}
      target="_blank"
      rel="noopener noreferrer"
      className="block rounded-lg border border-[#2a2a3a] bg-[#12121f] p-4 hover:border-[#00f0ff]/30 transition-colors"
    >
      <div className="flex items-center gap-4">
        {item.avatar_url ? (
          <img
            src={String(item.avatar_url)}
            alt=""
            className="w-10 h-10 rounded-full"
          />
        ) : null}
        <div>
          <h3 className="text-[#00f0ff] font-medium">
            {String(item.login)}
          </h3>
          <p className="text-xs text-[#8888aa]">
            {String(item.type)}
          </p>
        </div>
      </div>
    </a>
  );
}

function SkeletonList() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="rounded-lg border border-[#2a2a3a] bg-[#12121f] p-4 animate-pulse"
        >
          <div className="h-4 bg-[#2a2a3a] rounded w-1/3 mb-3" />
          <div className="h-3 bg-[#2a2a3a] rounded w-2/3 mb-2" />
          <div className="h-3 bg-[#2a2a3a] rounded w-1/4" />
        </div>
      ))}
    </div>
  );
}

function extractRepoName(url: string): string {
  // Extract "owner/repo" from a GitHub issue/PR URL
  const match = url.match(/github\.com\/([^/]+\/[^/]+)/);
  return match ? match[1] : "";
}
