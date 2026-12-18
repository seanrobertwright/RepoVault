"use client";

import {
  usePRDetail,
  usePRFiles,
  usePRReviews,
  usePRComments,
  usePRChecks,
} from "@/hooks/use-pr";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ErrorBody, GitHubJson, NewComment } from "@/generated/api-types";

/**
 * Aggregated hook for a full PR detail view.
 * Fetches PR detail, files, reviews, comments, and checks in parallel.
 * Provides a single refetch callback and loading/error states.
 */
export function usePRDetailView(
  owner: string,
  repo: string,
  number: number,
) {
  const prQuery = usePRDetail(owner, repo, number);
  const filesQuery = usePRFiles(owner, repo, number);
  const reviewsQuery = usePRReviews(owner, repo, number);
  const commentsQuery = usePRComments(owner, repo, number);

  // Checks need the head SHA from the PR detail
  const headSha = prQuery.data?.head?.sha ?? "";
  const checksQuery = usePRChecks(owner, repo, headSha);

  const isLoading =
    prQuery.isLoading ||
    filesQuery.isLoading ||
    reviewsQuery.isLoading ||
    commentsQuery.isLoading ||
    checksQuery.isLoading;

  const error =
    prQuery.error ||
    filesQuery.error ||
    reviewsQuery.error ||
    commentsQuery.error ||
    checksQuery.error;

  const refetch = () => {
    prQuery.refetch();
    filesQuery.refetch();
    reviewsQuery.refetch();
    commentsQuery.refetch();
    checksQuery.refetch();
  };

  return {
    pr: prQuery.data,
    files: filesQuery.data ?? [],
    reviews: reviewsQuery.data ?? [],
    comments: commentsQuery.data ?? [],
    checks: checksQuery.data,
    isLoading,
    error,
    refetch,
  };
}

/**
 * Mutation hook for adding a general comment to a PR.
 * Uses the GitHub Issues API since PR comments are issue comments.
 */
export function useAddPRComment(
  owner: string,
  repo: string,
  number: number
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: string) => {
      const res = await fetch(
        `/api/github/issues/${number}/comments?owner=${owner}&repo=${repo}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body } satisfies NewComment),
        }
      );
      if (!res.ok) {
        const err: Partial<ErrorBody> = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to add comment");
      }
      const comment: GitHubJson = await res.json();
      return comment;
    },
    onSuccess: () => {
      // Invalidate both PR-level and issue-level comment caches
      queryClient.invalidateQueries({
        queryKey: ["pr-comments", owner, repo, number],
      });
      queryClient.invalidateQueries({
        queryKey: ["issue-comments", owner, repo, number],
      });
      queryClient.invalidateQueries({
        queryKey: ["pr", owner, repo, number],
      });
    },
  });
}

// Re-export mutation hooks from use-pr for convenience
export { useMergePR, useSubmitReview } from "@/hooks/use-pr";
