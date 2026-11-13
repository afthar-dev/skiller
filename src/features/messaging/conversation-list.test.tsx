import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a) } };
});
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { userId: "u-me" } } }), onSessionEnded: () => () => undefined }));

import { hideCreator, resetAvailability } from "@/features/reels";
import { ConversationList } from "./conversation-list";
import { conversation, fail, message, ok, renderWithClient } from "./test-support";

beforeEach(() => {
  get.mockReset();
  resetAvailability();
});

describe("ConversationList", () => {
  it("lists conversations with name, preview, gig and unread count, linking to the thread", async () => {
    get.mockResolvedValue(
      ok({
        items: [
          conversation({ id: "c1", unreadCount: 3, lastMessage: message("m1", { body: "are you free?" }), gig: { id: "g1", slug: "logo", title: "Logo design" } }),
          conversation({ id: "c2", counterpart: { id: "u3", handle: "alan", displayName: "Alan Turing", headline: null, avatarAssetId: null, avatarUrl: null }, lastMessage: message("m2", { body: null, status: "REMOVED" }) }),
        ],
        nextCursor: null,
      }),
    );
    renderWithClient(<ConversationList />);
    const first = await screen.findByRole("link", { name: /Grace Hopper/ });
    expect(first).toHaveAttribute("href", "/messages/c1");
    expect(within(first).getByText("are you free?")).toBeInTheDocument();
    expect(within(first).getByText("About: Logo design")).toBeInTheDocument();
    expect(within(first).getByText("3 unread")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: /Alan Turing/ })).getByText("Message removed")).toBeInTheDocument();
  });

  it("marks the open conversation as current", async () => {
    get.mockResolvedValue(ok({ items: [conversation()], nextCursor: null }));
    renderWithClient(<ConversationList activeId="c1" />);
    expect(await screen.findByRole("link", { name: /Grace Hopper/ })).toHaveAttribute("aria-current", "page");
  });

  it("shows an empty state, and the archive on request", async () => {
    get.mockImplementation(async (_p: string, init: { params: { query?: { archived?: boolean } } }) =>
      ok({ items: init.params.query?.archived ? [conversation({ id: "c9", archived: true })] : [], nextCursor: null }),
    );
    renderWithClient(<ConversationList />);
    expect(await screen.findByText("No messages yet")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Archived" }));
    expect(await screen.findByRole("link", { name: /Grace Hopper/ })).toHaveAttribute("href", "/messages/c9");
    expect(get).toHaveBeenCalledWith("/v1/conversations", { params: { query: { archived: true, limit: 30 } } });
  });

  it("pages with Load more", async () => {
    get
      .mockResolvedValueOnce(ok({ items: [conversation({ id: "c1" })], nextCursor: "cur" }))
      .mockResolvedValueOnce(ok({ items: [conversation({ id: "c2", counterpart: { id: "u3", handle: "alan", displayName: "Alan Turing", headline: null, avatarAssetId: null, avatarUrl: null } })], nextCursor: null }));
    renderWithClient(<ConversationList />);
    await userEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("link", { name: /Alan Turing/ })).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith("/v1/conversations", { params: { query: { cursor: "cur", limit: 30 } } });
  });

  it("does not list people blocked in this visit", async () => {
    get.mockResolvedValue(ok({ items: [conversation()], nextCursor: null }));
    renderWithClient(<ConversationList />);
    await screen.findByRole("link", { name: /Grace Hopper/ });
    hideCreator({ id: "u-them", handle: "grace" });
    await waitFor(() => expect(screen.queryByRole("link", { name: /Grace Hopper/ })).not.toBeInTheDocument());
  });

  it("offers a retry when loading fails", async () => {
    get.mockResolvedValueOnce(fail(500)).mockResolvedValue(ok({ items: [conversation()], nextCursor: null }));
    renderWithClient(<ConversationList />);
    await userEvent.click(await screen.findByRole("button", { name: /retry/i }));
    expect(await screen.findByRole("link", { name: /Grace Hopper/ })).toBeInTheDocument();
  });
});
