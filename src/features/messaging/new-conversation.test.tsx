import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) } };
});
let me = { profile: { userId: "u-me", handle: "ada" } };
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me }), onSessionEnded: () => () => undefined }));
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));

import { NewConversation } from "./new-conversation";
import { conversation, fail, message, ok, renderWithClient } from "./test-support";

const seller = { id: "u-s", handle: "grace", displayName: "Grace Hopper", headline: null, avatarAssetId: null, avatarUrl: null };
const gig = { id: "g1", slug: "logo", title: "Logo design", seller, paymentNotice: "Payments happen outside Skiller." };
const profile = { handle: "grace", displayName: "Grace Hopper", avatarUrl: null };

beforeEach(() => {
  [get, post, replace].forEach((m) => m.mockReset());
  me = { profile: { userId: "u-me", handle: "ada" } };
  get.mockImplementation(async (path: string) => {
    if (path === "/v1/gigs/{slug}") return ok(gig);
    if (path === "/v1/profiles/{handle}") return ok(profile);
    return ok({ items: [], nextCursor: null });
  });
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const write = async (text: string) => {
  await userEvent.type(await screen.findByRole("textbox"), text);
  await userEvent.click(screen.getByRole("button", { name: "Send message" }));
};

describe("NewConversation", () => {
  it("from a gig: shows the seller, the gig and the payment notice, and starts the conversation with the gig id", async () => {
    post.mockResolvedValue(ok({ conversation: conversation({ id: "c7" }), message: message("m1") }, 201));
    renderWithClient(<NewConversation gigId="g1" slug="logo" />);
    expect(await screen.findByText("Grace Hopper")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Logo design" })).toHaveAttribute("href", "/gigs/logo");
    expect(screen.getByRole("note")).toHaveTextContent("Payments happen outside Skiller.");
    await write("Hello, are you free?");
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/conversations", { body: { recipientHandle: "grace", gigId: "g1", message: "Hello, are you free?", clientMessageId: expect.stringMatching(UUID) } }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/messages/c7"));
  });

  it("from a profile: no gig id is sent", async () => {
    post.mockResolvedValue(ok({ conversation: conversation({ id: "c8" }), message: message("m1") }, 200));
    renderWithClient(<NewConversation to="grace" />);
    await write("Hi Grace");
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/conversations", { body: { recipientHandle: "grace", message: "Hi Grace", clientMessageId: expect.stringMatching(UUID) } }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/messages/c8"));
  });

  it("says the neutral thing and turns the box off when the API refuses", async () => {
    post.mockResolvedValue(fail(403, "MESSAGING_NOT_ALLOWED"));
    renderWithClient(<NewConversation to="grace" />);
    await write("Hi");
    expect(await screen.findByRole("status")).toHaveTextContent("You can't message this person.");
    expect(screen.getByRole("textbox")).toBeDisabled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows the API's message on a 429 and keeps the text", async () => {
    post.mockResolvedValue({ error: { error: { code: "RATE_LIMITED", message: "You can message 20 new people a day.", details: null } }, response: { status: 429 } });
    renderWithClient(<NewConversation to="grace" />);
    await write("Hi");
    expect(await screen.findByRole("alert")).toHaveTextContent("You can message 20 new people a day.");
    expect(screen.getByRole("textbox")).toHaveValue("Hi");
  });

  it("a retry after a timeout reuses the clientMessageId, so the seller gets the opening message once; editing the text starts a new attempt", async () => {
    post
      .mockRejectedValueOnce(new TypeError("network timeout"))
      .mockRejectedValueOnce(new TypeError("network timeout"))
      .mockResolvedValueOnce(ok({ conversation: conversation({ id: "c9" }), message: message("m1") }, 200));
    renderWithClient(<NewConversation gigId="g1" slug="logo" />);
    await write("Hello");
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: /Retry/ }));
    await screen.findByRole("alert");
    await userEvent.type(screen.getByRole("textbox"), "!");
    await userEvent.click(screen.getByRole("button", { name: /Send|Retry/ }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/messages/c9"));
    const keys = post.mock.calls.map((c) => (c[1] as { body: { clientMessageId: string } }).body.clientMessageId);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("does not trust a gig id that does not match the gig page", async () => {
    renderWithClient(<NewConversation gigId="other" slug="logo" />);
    expect(await screen.findByText("We could not find who to write to")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("will not let a member message themselves", async () => {
    me = { profile: { userId: "u-s", handle: "Grace" } };
    renderWithClient(<NewConversation to="grace" />);
    expect(await screen.findByText("This is you")).toBeInTheDocument();
  });

  it("asks who to message when nothing was chosen", () => {
    renderWithClient(<NewConversation />);
    expect(screen.getByText("Who do you want to message?")).toBeInTheDocument();
  });

  it("says so when the profile is gone", async () => {
    get.mockResolvedValue({ error: { error: { code: "NOT_FOUND", message: "x", details: null } }, response: { status: 404 } });
    renderWithClient(<NewConversation to="ghost" />);
    expect(await screen.findByText("We could not find who to write to")).toBeInTheDocument();
  });
});
