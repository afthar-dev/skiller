import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a) }, getAccessToken: () => "tok", refreshSession: vi.fn().mockResolvedValue(null) };
});
const ended = vi.hoisted(() => new Set<() => void>());
let status: "signedIn" | "signedOut" = "signedIn";
vi.mock("@/features/auth", () => ({
  useSession: () => ({ status, me: status === "signedIn" ? { profile: { userId: "u-me", handle: "ada" } } : null }),
  onSessionEnded: (l: () => void) => {
    ended.add(l);
    return () => ended.delete(l);
  },
}));

import "./session-reset";
import { MessagingLive, startMessageStream, stopMessageStream } from "./use-message-stream";
import { UnreadBadge } from "./unread-badge";
import { getStreamStatus, getThread, resetMessaging } from "./store";
import { message, ok, renderWithClient } from "./test-support";

const enc = new TextEncoder();
let push: (text: string) => void;
let fetchMock: ReturnType<typeof vi.fn>;
let aborts: number;

function openStream() {
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        push = (t) => controller.enqueue(enc.encode(t));
        init.signal?.addEventListener("abort", () => {
          aborts++;
          controller.error(new DOMException("aborted", "AbortError"));
        });
      },
    });
    return new Response(body, { status: 200 });
  });
}

beforeEach(() => {
  status = "signedIn";
  stopMessageStream();
  resetMessaging();
  aborts = 0;
  get.mockReset();
  get.mockResolvedValue(ok({ count: 0 }));
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  openStream();
});
afterEach(() => {
  stopMessageStream();
  vi.unstubAllGlobals();
});

const frame = (id: string, senderId: string) => `event: message\ndata: ${JSON.stringify({ conversationId: "c1", message: message(id, { senderId }) })}\n\n`;

describe("the tab's message stream", () => {
  it("opens one stream however many places ask for it, and closes it on unmount", async () => {
    const { unmount } = renderWithClient(
      <>
        <MessagingLive />
        <MessagingLive />
      </>,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(new Headers((fetchMock.mock.calls[0] as [string, RequestInit])[1].headers).get("authorization")).toBe("Bearer tok");
    await waitFor(() => expect(getStreamStatus()).toBe("live"));
    unmount();
    expect(aborts).toBe(1);
    await waitFor(() => expect(getStreamStatus()).toBe("stopped"));
  });

  it("a stream that ends by itself (another tab replaced it) can be started again later", async () => {
    const { client } = renderWithClient(<MessagingLive />);
    await waitFor(() => expect(getStreamStatus()).toBe("live"));
    act(() => push("event: replaced\ndata: {}\n\n"));
    await waitFor(() => expect(getStreamStatus()).toBe("stopped"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    act(() => startMessageStream(client, "u-me"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("does not open a stream for someone who is signed out", () => {
    status = "signedOut";
    renderWithClient(<MessagingLive />);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("closes the stream and forgets the threads when the session ends", async () => {
    renderWithClient(<MessagingLive />);
    await waitFor(() => expect(getStreamStatus()).toBe("live"));
    act(() => push(frame("m1", "u-them")));
    await waitFor(() => expect(getThread("c1")).toHaveLength(1));
    act(() => ended.forEach((l) => l()));
    expect(aborts).toBe(1);
    expect(getThread("c1")).toHaveLength(0);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1)); // no reconnect after sign-out
  });

  it("raises the unread badge when someone else's message arrives, but not for my own", async () => {
    let reads = 0;
    get.mockImplementation(async (path: string) => (path === "/v1/me/blocks" ? ok({ items: [], nextCursor: null }) : ok({ count: reads++ === 0 ? 0 : 1 })));
    renderWithClient(
      <>
        <MessagingLive />
        <UnreadBadge />
      </>,
    );
    await waitFor(() => expect(getStreamStatus()).toBe("live"));
    await waitFor(() => expect(get).toHaveBeenCalledWith("/v1/conversations/unread-count"));
    expect(screen.queryByText("1 unread")).not.toBeInTheDocument();
    const calls = () => get.mock.calls.filter((c) => c[0] === "/v1/conversations/unread-count").length;
    const before = calls();
    act(() => push(frame("m1", "u-me")));
    await waitFor(() => expect(getThread("c1")).toHaveLength(1));
    expect(calls()).toBe(before);
    act(() => push(frame("m2", "u-them")));
    expect(await screen.findByText("1 unread")).toBeInTheDocument();
  });

  it("re-reads the unread count when the tab regains focus", async () => {
    renderWithClient(
      <>
        <MessagingLive />
        <UnreadBadge />
      </>,
    );
    await waitFor(() => expect(getStreamStatus()).toBe("live"));
    await waitFor(() => expect(get).toHaveBeenCalledWith("/v1/conversations/unread-count"));
    const calls = () => get.mock.calls.filter((c) => c[0] === "/v1/conversations/unread-count").length;
    const before = calls();
    get.mockResolvedValue(ok({ count: 4 }));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await screen.findByText("4 unread")).toBeInTheDocument();
    expect(calls()).toBeGreaterThan(before);
  });
});
