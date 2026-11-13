import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
const put = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a), PUT: (...a: unknown[]) => put(...a) } };
});
vi.mock("@/features/auth", () => ({
  useSession: () => ({ status: "signedIn", me: { profile: { userId: "u-me", handle: "ada" } } }),
  onSessionEnded: () => () => undefined,
}));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }), usePathname: () => "/messages/c1" }));
const toast = { error: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toast.error(...a), success: (...a: unknown[]) => toast.success(...a) } }));

import { resetAvailability } from "@/features/reels";
import { ingest, resetMessaging, setStreamStatus } from "./store";
import { Thread } from "./thread";
import { conversation, fail, message, ME, ok, renderWithClient, THEM } from "./test-support";
import type { Conversation, Message } from "./types";

let conv: Conversation;
let msgs: Message[];

beforeEach(() => {
  [get, post, put, push, toast.error, toast.success].forEach((m) => m.mockReset());
  resetMessaging();
  resetAvailability();
  conv = conversation({ unreadCount: 2 });
  msgs = [message("m1"), message("m2", { senderId: ME, body: "my reply" }), message("m3", { body: "latest from them" })];
  get.mockImplementation(async (path: string, init: { params: { query?: { archived?: boolean; after?: string } } }) => {
    if (path === "/v1/conversations") return ok({ items: init.params.query?.archived ? [] : [conv], nextCursor: null });
    if (path === "/v1/conversations/{id}/messages") {
      const after = init.params.query?.after;
      return ok({ items: after ? msgs.filter((m) => m.id > after) : [...msgs].reverse(), nextCursor: null });
    }
    if (path === "/v1/conversations/unread-count") return ok({ count: 0 });
    throw new Error(`unexpected GET ${path}`);
  });
  post.mockImplementation(async (path: string) => {
    if (path === "/v1/conversations/{id}/read") return ok({ conversationId: "c1", unreadCount: 0 });
    if (path === "/v1/reports") return ok({}, 201);
    if (path.endsWith("/archive") || path.endsWith("/unarchive")) return { response: { status: 204 } };
    throw new Error(`unexpected POST ${path}`);
  });
  put.mockResolvedValue({ response: { status: 204 } });
});

const openMenu = async () => userEvent.click(await screen.findByRole("button", { name: "More about this conversation" }));

describe("Thread", () => {
  it("shows the person, the gig and the off-platform payment notice, and the messages in order", async () => {
    conv = conversation({ gig: { id: "g1", slug: "logo", title: "Logo design" }, paymentNotice: "Payments happen outside Skiller." });
    renderWithClient(<Thread conversationId="c1" />);
    expect(await screen.findByRole("heading", { name: "Grace Hopper" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Logo design" })).toHaveAttribute("href", "/gigs/logo");
    expect(screen.getByRole("note")).toHaveTextContent("Payments happen outside Skiller.");
    const log = await screen.findByRole("log", { name: "Messages" });
    await waitFor(() => expect(within(log).getAllByRole("listitem")).toHaveLength(3));
    expect(within(log).getAllByRole("listitem").map((li) => li.textContent)).toEqual([expect.stringContaining("text m1"), expect.stringContaining("my reply"), expect.stringContaining("latest from them")]);
  });

  it("announces only new incoming messages, in its own polite region; the list itself is not live", async () => {
    renderWithClient(<Thread conversationId="c1" />);
    const log = await screen.findByRole("log", { name: "Messages" });
    await waitFor(() => expect(within(log).getAllByRole("listitem")).toHaveLength(3));
    expect(log).toHaveAttribute("aria-live", "off");
    const announce = () => screen.getByTestId("new-message-announcement");
    expect(announce()).toHaveAttribute("aria-live", "polite");
    expect(announce()).toHaveTextContent("");
    ingest("c1", message("m0", { body: "an older one", createdAt: "2026-11-13T09:00:00.000Z" })); // a "Load earlier" batch is older
    await waitFor(() => expect(within(log).getAllByRole("listitem")).toHaveLength(4));
    expect(announce()).toHaveTextContent("");
    ingest("c1", message("m5", { senderId: ME, body: "mine" }));
    await waitFor(() => expect(within(log).getAllByRole("listitem")).toHaveLength(5));
    expect(announce()).toHaveTextContent("");
    ingest("c1", message("m6", { body: "fresh" }));
    await waitFor(() => expect(announce()).toHaveTextContent("New message from Grace Hopper"));
  });

  it("says in plain sight when live updates are off, and not while the stream is live", async () => {
    renderWithClient(<Thread conversationId="c1" />);
    await screen.findByRole("log", { name: "Messages" });
    act(() => setStreamStatus("live"));
    expect(screen.queryByText("Live updates off")).not.toBeInTheDocument();
    act(() => setStreamStatus("down"));
    expect(await screen.findByText(/Live updates off/)).toBeVisible();
    act(() => setStreamStatus("live"));
    await waitFor(() => expect(screen.queryByText("Live updates off")).not.toBeInTheDocument());
  });

  it("marks the conversation read once it is on screen, and again for each new message from them", async () => {
    renderWithClient(<Thread conversationId="c1" />);
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/conversations/{id}/read", { params: { path: { id: "c1" } } }));
    expect(post.mock.calls.filter((c) => c[0] === "/v1/conversations/{id}/read")).toHaveLength(1);
    ingest("c1", message("m4", { body: "one more" }));
    await waitFor(() => expect(post.mock.calls.filter((c) => c[0] === "/v1/conversations/{id}/read")).toHaveLength(2));
    // Something I sent is not a reason to mark anything read.
    ingest("c1", message("m5", { senderId: ME, body: "ok" }));
    await screen.findByText("ok");
    expect(post.mock.calls.filter((c) => c[0] === "/v1/conversations/{id}/read")).toHaveLength(2);
  });

  it("sends a message and shows it once even when the stream delivers it first", async () => {
    const sent = message("m9", { senderId: ME, body: "see you" });
    post.mockImplementation(async (path: string) => {
      if (path === "/v1/conversations/{id}/messages") {
        ingest("c1", sent);
        return ok(sent, 201);
      }
      return ok({}, 200);
    });
    renderWithClient(<Thread conversationId="c1" />);
    await screen.findByText("latest from them");
    await userEvent.type(screen.getByRole("textbox", { name: "Message" }), "see you");
    await userEvent.click(screen.getByRole("button", { name: /^Send/ }));
    await waitFor(() => expect(screen.getAllByText("see you")).toHaveLength(1));
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("");
  });

  it("keeps the text and offers Retry when sending fails, with no message added", async () => {
    post.mockImplementation(async (path: string) => (path === "/v1/conversations/{id}/messages" ? fail(500) : ok({}, 200)));
    renderWithClient(<Thread conversationId="c1" />);
    await screen.findByText("latest from them");
    await userEvent.type(screen.getByRole("textbox", { name: "Message" }), "draft");
    await userEvent.click(screen.getByRole("button", { name: /^Send/ }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("draft");
    expect(screen.queryByText("draft", { selector: "div" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry/ })).toBeInTheDocument();
  });

  it("shows a hidden message as removed, without its words", async () => {
    msgs = [message("m1", { body: null, status: "HIDDEN" })];
    renderWithClient(<Thread conversationId="c1" />);
    expect(await screen.findByText("Message removed")).toBeInTheDocument();
  });

  it("reports the latest message from them once, however often the button is pressed", async () => {
    renderWithClient(<Thread conversationId="c1" />);
    await screen.findByText("latest from them");
    await openMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: /Report conversation/ }));
    await userEvent.click(await screen.findByRole("radio", { name: "Spam or misleading" }));
    const send = screen.getByRole("button", { name: "Send report" });
    await userEvent.dblClick(send);
    await screen.findByText("Thanks for telling us");
    const reports = post.mock.calls.filter((c) => c[0] === "/v1/reports");
    expect(reports).toHaveLength(1);
    expect(reports[0][1]).toEqual({ body: { targetType: "GIG_MESSAGE", targetId: "m3", reason: "SPAM" } });
  });

  it("reports one message from its own button", async () => {
    renderWithClient(<Thread conversationId="c1" />);
    await screen.findByText("text m1");
    await userEvent.click(screen.getAllByRole("button", { name: "Report this message" })[0]);
    await userEvent.click(await screen.findByRole("radio", { name: "Harassment or bullying" }));
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/reports", { body: { targetType: "GIG_MESSAGE", targetId: "m1", reason: "HARASSMENT" } }));
  });

  it("blocks after confirmation, hides the conversation and leaves the thread", async () => {
    renderWithClient(<Thread conversationId="c1" />);
    await screen.findByText("latest from them");
    await openMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: /Block @grace/ }));
    expect(put).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: "Block" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith("/v1/blocks/{handle}", { params: { path: { handle: "grace" } } }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/messages"));
  });

  it("hides what a blocked person wrote and turns the box off", async () => {
    renderWithClient(<Thread conversationId="c1" />);
    await screen.findByText("latest from them");
    const { hideCreator } = await import("@/features/reels");
    hideCreator({ id: THEM, handle: "grace" });
    await waitFor(() => expect(screen.queryByText("latest from them")).not.toBeInTheDocument());
    expect(screen.getByText("my reply")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(/You blocked @grace/);
  });

  it("archives and goes back to the inbox; an archived one offers to move back", async () => {
    renderWithClient(<Thread conversationId="c1" />);
    await screen.findByText("latest from them");
    await openMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: "Archive" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/conversations/{id}/archive", { params: { path: { id: "c1" } } }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/messages"));
  });

  it("unarchives from the archive", async () => {
    conv = conversation({ archived: true });
    get.mockImplementation(async (path: string, init: { params: { query?: { archived?: boolean; after?: string } } }) => {
      if (path === "/v1/conversations") return ok({ items: init.params.query?.archived ? [conv] : [], nextCursor: null });
      if (path === "/v1/conversations/{id}/messages") return ok({ items: [...msgs].reverse(), nextCursor: null });
      return ok({ count: 0 });
    });
    renderWithClient(<Thread conversationId="c1" />);
    await screen.findByText("latest from them");
    await openMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: "Move to inbox" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/conversations/{id}/unarchive", { params: { path: { id: "c1" } } }));
  });

  it("says so when the conversation is not the member's", async () => {
    get.mockImplementation(async (path: string) => (path === "/v1/conversations" ? ok({ items: [], nextCursor: null }) : ok({ items: [], nextCursor: null })));
    renderWithClient(<Thread conversationId="nope" />);
    expect(await screen.findByText("We could not find this conversation")).toBeInTheDocument();
  });
});
