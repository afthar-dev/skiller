import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) } };
});
const session = { status: "signedIn" as "signedIn" | "signedOut" };
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: session.status }) }));

import { NotificationsBell } from "./bell";
import { NotificationsList, internalPath } from "./notifications-list";
import { POLL_MS } from "./queries";

const ok = (data: unknown) => ({ data, response: { status: 200 } });
const note = (id: string, over: Record<string, unknown> = {}) => ({ id, type: "reel.like", title: `Title ${id}`, body: `Body ${id}`, link: `/reels/${id}`, data: null, readAt: null, createdAt: "2026-11-13T08:00:00.000Z", ...over });

let unread = 2;
let items = [note("n1"), note("n2"), note("n3", { readAt: "2026-11-12T08:00:00.000Z" })];

function setup(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) };
}

beforeEach(() => {
  [get, post].forEach((m) => m.mockReset());
  session.status = "signedIn";
  unread = 2;
  items = [note("n1"), note("n2"), note("n3", { readAt: "2026-11-12T08:00:00.000Z" })];
  get.mockImplementation(async (path: string) => (path === "/v1/notifications/unread-count" ? ok({ count: unread }) : ok({ items, nextCursor: null })));
  post.mockImplementation(async (path: string) => {
    if (path === "/v1/notifications/read-all") {
      unread = 0;
      return ok({ updated: 2 });
    }
    unread = Math.max(0, unread - 1);
    return ok({});
  });
});
afterEach(() => vi.useRealTimers());

describe("NotificationsBell", () => {
  it("shows the unread count on a link to the notifications page", async () => {
    setup(<NotificationsBell />);
    const link = await screen.findByRole("link", { name: "Notifications, 2 unread" });
    expect(link).toHaveAttribute("href", "/notifications");
    expect(link).toHaveTextContent("2");
  });

  it("shows 99+ for a large count and no number for none", async () => {
    unread = 250;
    const { unmount } = setup(<NotificationsBell />);
    expect(await screen.findByText("99+")).toBeInTheDocument();
    unmount();
    unread = 0;
    setup(<NotificationsBell />);
    expect(await screen.findByRole("link", { name: "Notifications" })).toBeInTheDocument();
  });

  it("is absent for a visitor and asks nothing", () => {
    session.status = "signedOut";
    const { container } = setup(<NotificationsBell />);
    expect(container).toBeEmptyDOMElement();
    expect(get).not.toHaveBeenCalled();
  });

  it("asks again every minute", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    setup(<NotificationsBell />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
    expect(get).toHaveBeenCalledTimes(1);
    unread = 5;
    await act(async () => void (await vi.advanceTimersByTimeAsync(POLL_MS + 10)));
    expect(get).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("link", { name: "Notifications, 5 unread" })).toBeInTheDocument();
  });

  it("asks again when the member comes back to the tab", async () => {
    setup(<NotificationsBell />);
    await screen.findByRole("link", { name: "Notifications, 2 unread" });
    unread = 7;
    await act(async () => {
      window.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByRole("link", { name: "Notifications, 7 unread" })).toBeInTheDocument();
  });
});

describe("NotificationsList", () => {
  it("lists notifications and drops the bell count when one is read", async () => {
    setup(
      <>
        <NotificationsBell />
        <NotificationsList />
      </>,
    );
    expect(await screen.findByText("Title n1")).toBeInTheDocument();
    expect(await screen.findByText("2 unread")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Mark as read/ })).toHaveLength(2);

    await userEvent.click(screen.getByRole("button", { name: "Mark as read: Title n1" }));
    expect(post).toHaveBeenCalledWith("/v1/notifications/{id}/read", { params: { path: { id: "n1" } } });
    await waitFor(() => expect(screen.getByRole("link", { name: "Notifications, 1 unread" })).toBeInTheDocument());
    expect(screen.getAllByRole("button", { name: /^Mark as read/ })).toHaveLength(1);
    expect(screen.getByText("1 unread")).toBeInTheDocument();
  });

  it("marks one read when its link is opened", async () => {
    setup(<NotificationsList />);
    const link = await screen.findByRole("link", { name: "Title n2" });
    expect(link).toHaveAttribute("href", "/reels/n2");
    await userEvent.click(link);
    expect(post).toHaveBeenCalledWith("/v1/notifications/{id}/read", { params: { path: { id: "n2" } } });
  });

  it("marks everything read at once", async () => {
    setup(
      <>
        <NotificationsBell />
        <NotificationsList />
      </>,
    );
    await screen.findByText("Title n1");
    await userEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await waitFor(() => expect(screen.getByText("You are up to date")).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^Mark as read/ })).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Mark all read" })).toBeDisabled();
  });

  it("puts the dot and the count back when marking fails", async () => {
    post.mockResolvedValue({ error: { error: { code: "INTERNAL", message: "m", details: null }, requestId: "r" }, response: { status: 500 } });
    setup(
      <>
        <NotificationsBell />
        <NotificationsList />
      </>,
    );
    await screen.findByText("Title n1");
    await userEvent.click(screen.getByRole("button", { name: "Mark as read: Title n1" }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Mark as read/ })).toHaveLength(2));
    expect(screen.getByRole("link", { name: "Notifications, 2 unread" })).toBeInTheDocument();
  });

  it("shows text, not a link, for anything that is not a path inside the app", async () => {
    items = [note("n1", { link: "https://evil.example/x" }), note("n2", { link: "//evil.example" }), note("n3", { link: null })];
    setup(<NotificationsList />);
    await screen.findByText("Title n1");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(internalPath("/reels/abc")).toBe("/reels/abc");
    expect(internalPath("//x.test")).toBeNull();
    expect(internalPath("javascript:alert(1)")).toBeNull();
  });

  it("says when there is nothing", async () => {
    items = [];
    unread = 0;
    setup(<NotificationsList />);
    expect(await screen.findByText("No notifications yet")).toBeInTheDocument();
  });
});

describe("links from message and gig notifications", () => {
  it("a new-message notification opens its thread and is marked read on the way", async () => {
    items = [note("n9", { type: "message.new", title: "New message from Grace", link: "/messages/c-42" })];
    unread = 1;
    setup(<NotificationsList />);
    const link = await screen.findByRole("link", { name: "New message from Grace" });
    expect(link).toHaveAttribute("href", "/messages/c-42");
    await userEvent.click(link);
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/notifications/{id}/read", { params: { path: { id: "n9" } } }));
  });

  it("a gig notification opens the gig in Studio, and one pointing outside the app is only text", async () => {
    items = [
      note("g1", { type: "moderation.hidden", title: "Your gig was hidden", link: "/studio/gigs/gig-7" }),
      note("g2", { type: "promo", title: "Offsite", link: "https://example.com/x" }),
    ];
    setup(<NotificationsList />);
    expect(await screen.findByRole("link", { name: "Your gig was hidden" })).toHaveAttribute("href", "/studio/gigs/gig-7");
    expect(screen.queryByRole("link", { name: "Offsite" })).not.toBeInTheDocument();
    expect(screen.getByText("Offsite")).toBeInTheDocument();
  });
});
