"use client";

import { useState, useEffect } from "react";
import { Sparkles, ExternalLink, Star, GitFork, RefreshCw, AlertCircle } from "lucide-react";

interface Recommendation {
  githubId: number;
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  url: string;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  reason: string;
}

export function TrendingClient() {
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRecommendations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/trending");
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch recommendations");
      }
      
      setRecommendations(data.recommendations || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecommendations();
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-6 bg-[#16162a] rounded-xl border border-[#ff8c00]/20 shadow-[0_0_30px_rgba(255,140,0,0.05)]">
        <RefreshCw className="w-12 h-12 text-[#ff8c00] animate-spin" style={{ filter: "drop-shadow(0 0 10px rgba(255,140,0,0.5))" }} />
        <div className="text-center">
          <h3 className="text-lg font-medium text-[#e0e0ff] mb-2">Analyzing your interests...</h3>
          <p className="text-sm text-[#8888aa] max-w-sm">
            Claude is reviewing your existing repositories and matching them against the top trending projects on GitHub right now. This usually takes 10-15 seconds.
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 bg-[#16162a] rounded-xl border border-red-500/30">
        <AlertCircle className="w-10 h-10 text-red-400" />
        <p className="text-red-400 font-medium">{error}</p>
        <button 
          onClick={fetchRecommendations}
          className="px-4 py-2 mt-2 bg-red-400/10 hover:bg-red-400/20 text-red-400 rounded-lg text-sm transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (recommendations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-[#8888aa] bg-[#16162a] rounded-xl border border-gray-800">
        <p>No recommendations could be generated at this time.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <p className="text-[#8888aa] font-medium text-sm flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#ff8c00]" />
          Top {recommendations.length} AI Matches
        </p>
        <button
          onClick={fetchRecommendations}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-[#ff8c00]/10 text-[#ff8c00] hover:bg-[#ff8c00]/20 rounded-lg transition-colors border border-[#ff8c00]/20"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Matches
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5">
        {recommendations.map((repo) => (
          <div 
            key={repo.githubId} 
            className="flex flex-col bg-[#16162a] border border-[#ff8c00]/20 rounded-xl overflow-hidden hover:border-[#ff8c00]/50 transition-colors shadow-[0_4px_20px_rgba(0,0,0,0.2)]"
          >
            {/* AI Explanation Header */}
            <div className="bg-[#ff8c00]/5 px-5 py-4 border-b border-[#ff8c00]/10 flex gap-4">
              <Sparkles className="w-6 h-6 text-[#ff8c00] shrink-0 mt-0.5" style={{ filter: "drop-shadow(0 0 8px rgba(255,140,0,0.6))" }} />
              <div>
                <h4 className="text-xs font-bold text-[#ff8c00] uppercase tracking-wider mb-1">Why Claude Recommends This</h4>
                <p className="text-[#e0e0ff] text-sm leading-relaxed">{repo.reason}</p>
              </div>
            </div>

            {/* Repo Info */}
            <div className="p-5 flex flex-col sm:flex-row justify-between gap-6 items-start sm:items-center">
              <div className="flex-1">
                <a 
                  href={repo.url} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="group flex items-center gap-2"
                >
                  <h3 className="text-xl font-bold text-[#e0e0ff] group-hover:text-[#00f0ff] transition-colors">
                    {repo.fullName}
                  </h3>
                  <ExternalLink className="w-4 h-4 text-[#8888aa] group-hover:text-[#00f0ff] opacity-0 group-hover:opacity-100 transition-all" />
                </a>
                
                {repo.description && (
                  <p className="text-[#8888aa] text-sm mt-2 line-clamp-2">
                    {repo.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-4 mt-4 text-xs font-medium text-[#8888aa]">
                  {repo.language && (
                    <span className="flex items-center gap-1.5 px-2 py-1 bg-[#22223a] rounded-md border border-gray-700/50">
                      <span className="w-2 h-2 rounded-full bg-[#00f0ff]"></span>
                      {repo.language}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Star className="w-4 h-4 text-yellow-500" />
                    {repo.stargazersCount.toLocaleString()}
                  </span>
                  <span className="flex items-center gap-1">
                    <GitFork className="w-4 h-4" />
                    {repo.forksCount.toLocaleString()}
                  </span>
                </div>
              </div>

              <a 
                href={repo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 bg-[#00f0ff]/10 hover:bg-[#00f0ff]/20 text-[#00f0ff] rounded-lg font-medium text-sm transition-colors border border-[#00f0ff]/20 whitespace-nowrap"
              >
                View on GitHub
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
