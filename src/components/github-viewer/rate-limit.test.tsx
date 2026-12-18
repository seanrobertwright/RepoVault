import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { CommitList, IssueList } from "@/generated/api-types";
import { CommitsTab } from "./CommitsTab";
import { IssuesTab } from "./IssuesTab";

// The viewer shows how much of GitHub's rate limit is left. A list reports it only when
// its answer says.

const date = "2026-01-02T03:04:05Z";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the rate limit a list reports", () => {
  it("is GitHub's, for the commits", async () => {
    const answer: CommitList = {
      items: [{ sha: "a".repeat(40), html_url: "", author: null, commit: { message: "Start", author: { name: "octo", date } } }],
      hasMore: false,
      rateLimitRemaining: 4321,
      rateLimitReset: 1700000000,
    };
    vi.stubGlobal("fetch", async () => Response.json(answer));
    const onRateLimitUpdate = vi.fn();

    render(<CommitsTab owner="octo" name="repo" onRateLimitUpdate={onRateLimitUpdate} />);

    await screen.findByText("Start");
    expect(onRateLimitUpdate).toHaveBeenCalledWith(4321, 1700000000);
  });

  it("is nothing for the issues, whose answer doesn't say", async () => {
    const answer: IssueList = {
      items: [{ number: 1, title: "A bug", state: "open", html_url: "", labels: [], created_at: date, updated_at: date }],
      hasMore: false,
    };
    vi.stubGlobal("fetch", async () => Response.json(answer));
    const onRateLimitUpdate = vi.fn();

    render(<IssuesTab owner="octo" name="repo" onRateLimitUpdate={onRateLimitUpdate} />);

    await screen.findByText("A bug");
    expect(onRateLimitUpdate).not.toHaveBeenCalled();
  });
});
