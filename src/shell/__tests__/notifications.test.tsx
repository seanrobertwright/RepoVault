import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

const NOTIFICATION = {
  id: "n1",
  reason: "review_requested",
  subject: { title: "Fix the parser", type: "PullRequest", url: "https://api.github.com/x" },
  repository: { full_name: "octo/busy", owner: "octo", name: "busy" },
  unread: true,
  updated_at: "2026-12-07T09:30:00.000Z",
  priority: "high",
  internalUrl: "/octo/busy/pulls/7",
  isInternalLink: true,
};

describe("notifications", () => {
  it("lists unread notifications, and all of them on request", async () => {
    const read = { ...NOTIFICATION, id: "n2", unread: false, subject: { ...NOTIFICATION.subject, title: "Old news" } };
    const api = fakeApi({
      "/api/github/notifications": () => Response.json({ items: [NOTIFICATION], hasMore: false }),
    });
    openShell("/notifications");

    expect(await screen.findByRole("heading", { name: "Notifications" })).toBeVisible();
    expect(await screen.findByRole("link", { name: /Fix the parser/ })).toHaveAttribute(
      "href",
      "/octo/busy/pulls/7?reason=review_requested",
    );

    api.answers["/api/github/notifications"] = () =>
      Response.json({ items: [NOTIFICATION, read], hasMore: false });
    fireEvent.click(screen.getByRole("button", { name: "All" }));

    expect(await screen.findByText("Old news")).toBeVisible();
    expect(api.sent("GET /api/github/notifications").at(-1)!.query.get("all")).toBe("true");
  });

  it("says which filters are on, and refreshes on request", async () => {
    const api = fakeApi({
      "/api/github/notifications": () => Response.json({ items: [NOTIFICATION], hasMore: false }),
    });
    openShell("/notifications");
    await screen.findByText("Fix the parser");
    const page = within(screen.getByRole("main"));
    const filtersOn = () =>
      page.getAllByRole("button", { pressed: true }).map((button) => button.textContent);
    expect(filtersOn()).toEqual(["Unread", "All priorities"]);

    fireEvent.click(page.getByRole("button", { name: "All" }));
    fireEvent.click(page.getByRole("button", { name: "Urgent" }));
    expect(filtersOn()).toEqual(["All", "Urgent"]);

    fireEvent.click(page.getByRole("button", { name: "All priorities" }));
    api.answers["/api/github/notifications"] = () =>
      Response.json({
        items: [{ ...NOTIFICATION, subject: { ...NOTIFICATION.subject, title: "Just in" } }],
        hasMore: false,
      });
    await waitFor(() =>
      expect(page.getByRole("button", { name: "Refresh notifications" })).toBeEnabled(),
    );
    fireEvent.click(page.getByRole("button", { name: "Refresh notifications" }));
    expect(await screen.findByText("Just in")).toBeVisible();
  });

  it("marks every notification as read", async () => {
    const api = fakeApi({
      "/api/github/notifications": () => Response.json({ items: [NOTIFICATION], hasMore: false }),
      "/api/github/notifications/read-all": () => Response.json({ success: true }),
    });
    openShell("/notifications");
    await screen.findByText("Fix the parser");
    api.answers["/api/github/notifications"] = () => Response.json({ items: [], hasMore: false });

    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));

    expect(await screen.findByText("All caught up")).toBeVisible();
    await waitFor(() => expect(screen.queryByText("Fix the parser")).toBeNull());
  });
});
