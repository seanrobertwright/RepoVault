import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

describe("followed users", () => {
  it("shows who the user follows, and follows a follower back", async () => {
    const follow = (login: string) => ({ id: login, login, followedAt: "2026-12-07T09:30:00.000Z" });
    const api = fakeApi({
      "/api/user-vault": () => Response.json({ users: [follow("grace")] }),
      "/api/github/users/followers": () =>
        Response.json({ followers: [{ login: "ada", avatar_url: "https://avatars.test/ada" }] }),
    });
    openShell("/user-vault");

    expect(await screen.findByRole("heading", { name: "User Vault" })).toBeVisible();
    expect(await screen.findByRole("button", { name: /^Following ?\(1\)$/ })).toBeVisible();
    const followBack = await screen.findByRole("button", { name: /Follow back/i });
    api.answers["/api/user-vault"] = () => Response.json({ users: [follow("grace"), follow("ada")] });

    fireEvent.click(followBack);

    expect(await screen.findByRole("button", { name: /^Following ?\(2\)$/ })).toBeVisible();
    expect(api.sent("POST /api/user-vault")[0].body).toEqual({ login: "ada" });
  });
});
