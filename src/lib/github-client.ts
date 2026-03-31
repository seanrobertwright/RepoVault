import { Octokit } from "octokit";
import { throttling } from "@octokit/plugin-throttling";
import { retry } from "@octokit/plugin-retry";
import type { Endpoints } from "@octokit/types";

const ThrottledOctokit = Octokit.plugin(throttling, retry);

export function createGitHubClient(token: string) {
  return new ThrottledOctokit({
    auth: token,
    throttle: {
      onRateLimit: (retryAfter: number, options: object, octokit: unknown, retryCount: number) => {
        if (retryCount < 2) return true;
        return false;
      },
      onSecondaryRateLimit: (retryAfter: number, options: object, octokit: unknown, retryCount: number) => {
        if (retryCount < 1) return true;
        return false;
      },
    },
  });
}

export type { Octokit };
export type { Endpoints };
