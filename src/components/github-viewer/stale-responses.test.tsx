import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AddToCollectionButton } from "./AddToCollectionButton";
import { CommitsTab } from "./CommitsTab";
import { FileTreeBrowser } from "./FileTreeBrowser";
import { IssuesTab } from "./IssuesTab";
import { ManagementTab } from "./ManagementTab";
import { PullRequestsTab } from "./PullRequestsTab";
import { ReadmeViewer } from "./ReadmeViewer";
import { WikiTab } from "./WikiTab";
import { CollaboratorsSettings } from "./settings/CollaboratorsSettings";
import { GeneralSettings } from "./settings/GeneralSettings";

vi.mock("@/components/editor/branch-selector", () => ({ BranchSelector: () => null }));

const SLOW = "slow-repo";
const FAST = "fast-repo";
const date = "2026-01-02T03:04:05Z";
const user = { login: "octo", avatar_url: "" };

/** Everything the user can read, including what is typed into fields. */
function shown(): string {
  const fields = [...document.querySelectorAll("input")].map((input) => input.value);
  return [document.body.textContent, ...fields].join(" ");
}

/** Answers with `body`, but holds every request `isSlow` picks until `release` is called. */
function stubFetch(isSlow: (url: string) => boolean, body: (url: string) => unknown) {
  let open = () => {};
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  vi.stubGlobal("fetch", async (url: string) => {
    if (isSlow(url)) await gate;
    return Response.json(body(url));
  });
  return async () => {
    await act(async () => {
      open();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
}

const repoIn = (url: string) => (url.includes(SLOW) ? SLOW : FAST);
const listOf = (item: (repo: string) => object) => (repo: string) => ({
  items: [item(repo)],
  hasMore: false,
});

const components: [string, (repo: string) => ReactElement, (repo: string, url: string) => unknown][] = [
  [
    "FileTreeBrowser",
    (repo) => <FileTreeBrowser repoId={repo} owner="octo" name="x" defaultBranch="main" />,
    (repo) => ({ type: "directory", items: [{ name: `${repo}.txt`, path: `${repo}.txt`, type: "file", size: 1 }] }),
  ],
  [
    "ReadmeViewer",
    (repo) => <ReadmeViewer repoId={repo} owner="octo" name="x" />,
    (repo) => ({ content: `About ${repo}` }),
  ],
  [
    "WikiTab",
    (repo) => <WikiTab owner="octo" name={repo} />,
    (repo, url) =>
      url.includes("&page=")
        ? { content: `Welcome to ${repo}` }
        : { hasWiki: true, pages: [{ name: `${repo}-home`, path: "" }] },
  ],
  [
    "CommitsTab",
    (repo) => <CommitsTab owner="octo" name={repo} />,
    listOf((repo) => ({
      sha: "a".repeat(40), html_url: "", author: null,
      commit: { message: `Start ${repo}`, author: { name: "octo", date } },
    })),
  ],
  [
    "IssuesTab",
    (repo) => <IssuesTab owner="octo" name={repo} />,
    listOf((repo) => ({
      number: 1, title: `Bug in ${repo}`, state: "open", html_url: "", labels: [],
      created_at: date, updated_at: date,
    })),
  ],
  [
    "PullRequestsTab",
    (repo) => <PullRequestsTab owner="octo" name={repo} />,
    listOf((repo) => ({
      number: 1, title: `Fix ${repo}`, state: "open", mergedState: "open", merged_at: null,
      html_url: "", created_at: date, head: { ref: "fix" },
    })),
  ],
  [
    "ManagementTab",
    (repo) => <ManagementTab owner="octo" name={repo} />,
    listOf((repo) => ({ name: `${repo}-branch`, protected: false, commit: { sha: "a".repeat(40) } })),
  ],
  [
    "GeneralSettings",
    (repo) => <GeneralSettings owner="octo" name={repo} />,
    (repo) => ({ name: repo, default_branch: "main", private: false }),
  ],
  [
    "CollaboratorsSettings",
    (repo) => <CollaboratorsSettings owner="octo" name={repo} />,
    listOf((repo) => ({ ...user, id: 1, login: `${repo}-user`, role_name: "admin", permissions: {} })),
  ],
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a slow answer for the previous repo", () => {
  it.each(components)("does not replace the current one in %s", async (_name, element, body) => {
    const release = stubFetch(
      (url) => repoIn(url) === SLOW,
      (url) => body(repoIn(url), url),
    );
    const { rerender } = render(element(SLOW));
    rerender(element(FAST));
    await waitFor(() => expect(shown()).toContain(FAST));

    await release();
    expect(shown()).toContain(FAST);
    expect(shown()).not.toContain(SLOW);
  });

  it("does not replace the current collections in AddToCollectionButton", async () => {
    const release = stubFetch(
      (url) => url.includes(SLOW),
      (url) => {
        const all = [{ id: "c1", name: "Tools" }, { id: "c2", name: "Games" }];
        if (url === "/api/collections") return all;
        return repoIn(url) === SLOW ? all : all.slice(0, 1);
      },
    );
    const { rerender } = render(<AddToCollectionButton repoId={SLOW} />);
    fireEvent.click(screen.getByRole("button"));
    rerender(<AddToCollectionButton repoId={FAST} />);
    expect(await screen.findByRole("button", { name: "1 Collection" })).toBeInTheDocument();

    await release();
    expect(screen.getByRole("button", { name: "1 Collection" })).toBeInTheDocument();
  });
});

describe("a slow answer for the previous view of the same repo", () => {
  it("does not replace the open wiki page", async () => {
    const release = stubFetch(
      (url) => url.includes("&page=Home"),
      (url) => {
        const page = new URL(url, "http://localhost").searchParams.get("page");
        return page
          ? { content: `Text of ${page}` }
          : { hasWiki: true, pages: [{ name: "Home", path: "" }, { name: "Setup", path: "" }] };
      },
    );
    render(<WikiTab owner="octo" name="repo" />);
    fireEvent.click(await screen.findByRole("button", { name: "Setup" }));
    expect(await screen.findByText("Text of Setup")).toBeInTheDocument();

    await release();
    expect(screen.getByText("Text of Setup")).toBeInTheDocument();
  });

  it("does not add a late page of commits to another repo's list", async () => {
    const release = stubFetch(
      (url) => url.includes("&page=2"),
      (url) => {
        const page = new URL(url, "http://localhost").searchParams.get("page");
        return {
          hasMore: true,
          items: [{
            sha: page!.repeat(40), html_url: "", author: null,
            commit: { message: `${repoIn(url)} page ${page}`, author: { name: "octo", date } },
          }],
        };
      },
    );
    const { rerender } = render(<CommitsTab owner="octo" name={SLOW} />);
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(screen.getByRole("button", { name: "Loading..." })).toBeDisabled();
    rerender(<CommitsTab owner="octo" name={FAST} />);
    await screen.findByText(`${FAST} page 1`);

    await release();
    expect(shown()).not.toContain(SLOW);

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText(`${FAST} page 2`)).toBeInTheDocument();
    expect(screen.getByText(`${FAST} page 1`)).toBeInTheDocument();
  });
});
