import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const trending = (name: string) => ({
  githubId: 1,
  fullName: `octo/${name}`,
  name,
  owner: "octo",
  description: `About ${name}`,
  url: `https://github.com/octo/${name}`,
  language: "Rust",
  stargazersCount: 5,
  forksCount: 0,
  topics: [],
  whyTrending: "Many new stars",
});

describe("trending", () => {
  it("loads the window and language in the address, and keeps it when the window changes", async () => {
    const api = fakeApi({
      "/api/trending": () => Response.json({ forYou: [], explore: [trending("daily")] }),
    });
    openShell("/trending?window=day&language=Rust");

    expect(await screen.findByRole("heading", { name: "Trending Repositories" })).toBeVisible();
    expect(await screen.findByText("About daily")).toBeVisible();
    const first = api.sent("GET /api/trending")[0].query;
    expect([first.get("window"), first.get("language")]).toEqual(["day", "Rust"]);

    api.answers["/api/trending"] = () => Response.json({ forYou: [], explore: [trending("monthly")] });
    fireEvent.click(screen.getByRole("button", { name: "This Month" }));

    expect(await screen.findByText("About monthly")).toBeVisible();
    await waitFor(() => expect(address()).toBe("/trending?window=month&language=Rust"));
    expect(api.count("GET /api/trending")).toBe(2);
  });
});
