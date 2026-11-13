import { act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) } };
});
vi.mock("@/features/auth", () => ({
  useSession: () => ({ status: "signedIn", me: { profile: { userId: "u-me", handle: "ada" } } }),
  onSessionEnded: () => () => undefined,
}));

import { POLL_MS, useMessages } from "./use-messages";
import { addMessages, getThread, ingest, resetMessaging, setStreamStatus } from "./store";
import { fail, message, ME, ok, renderHookWithClient } from "./test-support";

type Query = { after?: string; cursor?: string; limit?: number };
/** The API in miniature: newest-first pages, and `after` returning what is newer, oldest first. */
let server: ReturnType<typeof message>[];
function serve() {
  get.mockImplementation(async (_path: string, init: { params: { query?: Query } }) => {
    const q = init.params.query ?? {};
    if (q.after) return ok({ items: server.filter((m) => m.id > q.after!).sort((a, b) => (a.id < b.id ? -1 : 1)), nextCursor: null });
    const newestFirst = [...server].sort((a, b) => (a.id < b.id ? 1 : -1));
    return ok({ items: newestFirst.slice(0, q.limit ?? 30), nextCursor: null });
  });
}
const ids = () => getThread("c1").map((m) => m.id);

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  resetMessaging();
  server = [message("m1"), message("m2")];
  serve();
});
afterEach(() => vi.useRealTimers());

describe("useMessages", () => {
  it("loads the first page and shows it oldest first", async () => {
    const { result } = renderHookWithClient(() => useMessages("c1"));
    await waitFor(() => expect(result.current.messages.map((m) => m.id)).toEqual(["m1", "m2"]));
  });

  it("adds a streamed message once, even if polling or send bring it again", async () => {
    const { result } = renderHookWithClient(() => useMessages("c1"));
    await waitFor(() => expect(result.current.messages).toHaveLength(2));
    act(() => ingest("c1", message("m3")));
    act(() => ingest("c1", message("m3")));
    expect(ids()).toEqual(["m1", "m2", "m3"]);
  });

  it("while the stream is down polls ?after= every 10 s with the newest id, and stops when it is back", async () => {
    const { result } = renderHookWithClient(() => useMessages("c1"));
    await waitFor(() => expect(result.current.messages).toHaveLength(2));
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    const afterCalls = () => get.mock.calls.filter((c) => (c[1] as { params: { query?: Query } }).params.query?.after);

    server.push(message("m3"));
    act(() => setStreamStatus("down"));
    await flush();
    expect(ids()).toEqual(["m1", "m2", "m3"]);
    expect(afterCalls().at(-1)?.[1]).toMatchObject({ params: { path: { id: "c1" }, query: { after: "m2" } } });

    const before = afterCalls().length;
    server.push(message("m4"));
    await act(async () => void (await vi.advanceTimersByTimeAsync(POLL_MS)));
    expect(ids()).toContain("m4");
    expect(afterCalls().length).toBeGreaterThan(before);

    // Back on the stream: one catch-up for the gap, then no more polling.
    server.push(message("m5"));
    act(() => setStreamStatus("live"));
    await flush();
    expect(ids()).toContain("m5");
    const settled = afterCalls().length;
    await act(async () => void (await vi.advanceTimersByTimeAsync(POLL_MS * 3)));
    expect(afterCalls().length).toBe(settled);
    expect(ids()).toEqual(["m1", "m2", "m3", "m4", "m5"]);
  });

  it("after the stream returns, a message sent while it was down is fetched with ?after= and nothing doubles", async () => {
    const { result } = renderHookWithClient(() => useMessages("c1"));
    await waitFor(() => expect(result.current.messages).toHaveLength(2));
    act(() => setStreamStatus("live"));
    act(() => setStreamStatus("connecting")); // token expired: refresh and reconnect
    server.push(message("m3"), message("m4"));
    act(() => ingest("c1", message("m4"))); // m4 comes first over the new stream: asking after m4 would lose m3
    act(() => setStreamStatus("live"));
    await waitFor(() => expect(ids()).toEqual(["m1", "m2", "m3", "m4"]));
  });

  describe("send", () => {
    it("shows my message once when the stream delivers it before the response", async () => {
      const mine = message("m3", { senderId: ME, body: "hello" });
      post.mockImplementation(async () => {
        addMessages("c1", [mine]); // the stream is faster than the response
        return ok(mine, 201);
      });
      const { result } = renderHookWithClient(() => useMessages("c1"));
      await waitFor(() => expect(result.current.messages).toHaveLength(2));
      await act(async () => void (await result.current.send("hello")));
      expect(ids()).toEqual(["m1", "m2", "m3"]);
      expect(post).toHaveBeenCalledWith("/v1/conversations/{id}/messages", { params: { path: { id: "c1" } }, body: { body: "hello" } });
    });

    it("throws on failure, adds nothing, and a retry sends the same text again", async () => {
      post.mockResolvedValueOnce(fail(500)).mockResolvedValueOnce(ok(message("m3", { senderId: ME, body: "hello" }), 201));
      const { result } = renderHookWithClient(() => useMessages("c1"));
      await waitFor(() => expect(result.current.messages).toHaveLength(2));
      await act(async () => {
        await expect(result.current.send("hello")).rejects.toMatchObject({ status: 500 });
      });
      expect(ids()).toEqual(["m1", "m2"]);
      await act(async () => void (await result.current.send("hello")));
      expect(ids()).toEqual(["m1", "m2", "m3"]);
      expect(post).toHaveBeenCalledTimes(2);
    });

    it("does not send twice when the first attempt timed out but had reached the server", async () => {
      post.mockRejectedValueOnce(new TypeError("network timeout"));
      const { result } = renderHookWithClient(() => useMessages("c1"));
      await waitFor(() => expect(result.current.messages).toHaveLength(2));
      await act(async () => {
        await expect(result.current.send("hello")).rejects.toBeInstanceOf(TypeError);
      });
      server.push(message("m3", { senderId: ME, body: "hello" })); // it did arrive
      await act(async () => void (await result.current.send("hello")));
      expect(post).toHaveBeenCalledTimes(1);
      expect(ids()).toEqual(["m1", "m2", "m3"]);
    });

    it("ignores a second tap while one send is running", async () => {
      let release!: (v: unknown) => void;
      post.mockReturnValueOnce(new Promise((r) => (release = r)));
      const { result } = renderHookWithClient(() => useMessages("c1"));
      await waitFor(() => expect(result.current.messages).toHaveLength(2));
      let first!: Promise<unknown>;
      let second: unknown;
      await act(async () => {
        first = result.current.send("hello");
        second = await result.current.send("hello");
      });
      expect(second).toBeNull();
      await act(async () => {
        release(ok(message("m3", { senderId: ME, body: "hello" }), 201));
        await first;
      });
      expect(post).toHaveBeenCalledTimes(1);
      expect(ids()).toEqual(["m1", "m2", "m3"]);
    });
  });
});
