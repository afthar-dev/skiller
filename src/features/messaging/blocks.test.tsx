import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: vi.fn() }, getAccessToken: () => "tok", refreshSession: vi.fn().mockResolvedValue(null) };
});
vi.mock("@/features/auth", () => ({
  useSession: () => ({ status: "signedIn", me: { profile: { userId: "u-me", handle: "ada" } } }),
  onSessionEnded: () => () => undefined,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/messages" }));

import { resetAvailability } from "@/features/reels";
import { ConversationList } from "./conversation-list";
import { seedBlockedCreators } from "./blocks";
import { Thread } from "./thread";
import { UnreadBadge } from "./unread-badge";
import { conversation, ok, renderWithClient } from "./test-support";

const grace = { id: "u-grace", handle: "grace", displayName: "Grace Hopper", headline: null, avatarAssetId: null, avatarUrl: null };
const linus = { ...grace, id: "u-linus", handle: "linus", displayName: "Linus T" };
const convs = [
  conversation({ id: "c1", counterpart: grace, unreadCount: 2 }),
  conversation({ id: "c2", counterpart: linus, unreadCount: 3 }),
];

beforeEach(() => {
  get.mockReset();
  resetAvailability();
  get.mockImplementation(async (path: string, init: { params?: { query?: { cursor?: string } } }) => {
    if (path === "/v1/me/blocks") {
      return init.params?.query?.cursor
        ? ok({ items: [{ ...linus }], nextCursor: null })
        : ok({ items: [{ ...grace }], nextCursor: "next" });
    }
    if (path === "/v1/conversations/unread-count") return ok({ count: 5 });
    if (path === "/v1/conversations") return ok({ items: convs, nextCursor: null });
    if (path === "/v1/conversations/{id}/messages") return ok({ items: [], nextCursor: null });
    return ok({ items: [], nextCursor: null });
  });
});

describe("blocked people in messaging after a reload", () => {
  it("seeds the block list from /v1/me/blocks, all pages, and hides their conversations", async () => {
    renderWithClient(<ConversationList />);
    expect(await screen.findByText("Grace Hopper")).toBeInTheDocument();
    await seedBlockedCreators();
    await waitFor(() => expect(screen.queryByText("Grace Hopper")).not.toBeInTheDocument());
    expect(screen.queryByText("Linus T")).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/v1/me/blocks", expect.objectContaining({ params: { query: { cursor: "next" } } }));
  });

  it("keeps the composer off for a blocked person's thread", async () => {
    renderWithClient(<Thread conversationId="c1" />);
    expect(await screen.findByRole("textbox")).toBeEnabled();
    await seedBlockedCreators();
    await waitFor(() => expect(screen.getByRole("textbox")).toBeDisabled());
    expect(screen.getByRole("status")).toHaveTextContent("You blocked @grace");
  });

  it("the unread badge leaves out what blocked people sent", async () => {
    renderWithClient(
      <>
        <UnreadBadge />
        <ConversationList />
      </>,
    );
    await waitFor(() => expect(screen.getAllByText("5 unread").length).toBeGreaterThan(0));
    await seedBlockedCreators();
    await waitFor(() => expect(screen.queryByText("5 unread")).not.toBeInTheDocument());
  });

  it("leaves everything as it was when the list cannot be read", async () => {
    get.mockImplementation(async (path: string) => (path === "/v1/me/blocks" ? { error: { error: { code: "INTERNAL", message: "x", details: null } }, response: { status: 500 } } : ok({ items: convs, nextCursor: null })));
    renderWithClient(<ConversationList />);
    expect(await screen.findByText("Grace Hopper")).toBeInTheDocument();
    await expect(seedBlockedCreators()).resolves.toBe(false);
    expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
  });
});
