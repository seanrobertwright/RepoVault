"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CreatedBranch,
  DeletedFile,
  FileChange,
  FileDeletion,
  NewBranch,
  SavedFile,
} from "@/generated/api-types";
import { refusalMessage } from "@/lib/request-error";

/** The body of a request that failed, read as the API's error answer. */
async function failure(res: Response, fallback: string): Promise<Error> {
  return new Error(await refusalMessage(res, fallback));
}

export function useCommitFile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      owner: string;
      repo: string;
      path: string;
      content: string;
      message: string;
      sha?: string;
      branch?: string;
    }) => {
      const res = await fetch("/api/github/repos/contents", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data satisfies FileChange),
      });
      if (!res.ok) throw await failure(res, "Failed to commit file");
      const saved: SavedFile = await res.json();
      return saved;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branches"] });
    },
  });
}

export function useCreateBranch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      owner: string;
      repo: string;
      branch: string;
      sha: string;
    }) => {
      const res = await fetch("/api/github/repos/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data satisfies NewBranch),
      });
      if (!res.ok) throw await failure(res, "Failed to create branch");
      const created: CreatedBranch = await res.json();
      return created;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branches"] });
    },
  });
}

export function useDeleteFile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      owner: string;
      repo: string;
      path: string;
      sha: string;
      message: string;
      branch?: string;
    }) => {
      const res = await fetch("/api/github/repos/contents", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data satisfies FileDeletion),
      });
      if (!res.ok) throw await failure(res, "Failed to delete file");
      const deleted: DeletedFile = await res.json();
      return deleted;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branches"] });
    },
  });
}
