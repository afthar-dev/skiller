import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSseParser, openMessageStream, type StreamStatus } from "./stream";
import type { MessageStreamEvent } from "./types";

const enc = new TextEncoder();

const msg = (id: string): MessageStreamEvent => ({
  conversationId: "c1",
  message: { id, conversationId: "c1", senderId: "u2", body: `hi ${id}`, status: "VISIBLE", createdAt: "2026-11-13T10:00:00.000Z" },
});
const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** A response whose body yields the given chunks, then ends (or stays open until `hold` aborts). */
function sseResponse(chunks: string[], hold?: AbortSignal): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      if (hold) hold.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
      else controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

describe("createSseParser", () => {
  it("parses frames split across chunks, even inside a field and a multi-byte character", () => {
    const frames: Array<{ event: string; data: string }> = [];
    const parser = createSseParser((f) => frames.push(f));
    const bytes = enc.encode('event: message\ndata: {"t":"नमस्ते"}\n\nevent: expired\ndata: {}\n\n');
    for (let i = 0; i < bytes.length; i += 7) parser.push(bytes.slice(i, i + 7));
    expect(frames).toEqual([
      { event: "message", data: '{"t":"नमस्ते"}' },
      { event: "expired", data: "{}" },
    ]);
  });

  it("ignores heartbeat comments and handles CRLF line ends", () => {
    const frames: Array<{ event: string; data: string }> = [];
    const parser = createSseParser((f) => frames.push(f));
    parser.push(enc.encode(": ping\n\n"));
    parser.push(enc.encode("event: message\r\ndata: 1\r\n\r\n: ping\n\n"));
    expect(frames).toEqual([{ event: "message", data: "1" }]);
  });

  it("joins several data lines and defaults the event name to message", () => {
    const frames: Array<{ event: string; data: string }> = [];
    const parser = createSseParser((f) => frames.push(f));
    parser.push(enc.encode("data: a\ndata: b\n\n"));
    expect(frames).toEqual([{ event: "message", data: "a\nb" }]);
  });
});

describe("openMessageStream", () => {
  let token: string | null;
  let fetchMock: ReturnType<typeof vi.fn>;
  const events: MessageStreamEvent[] = [];
  const statuses: StreamStatus[] = [];
  const refresh = vi.fn();
  const sleeps: number[] = [];
  const sleep = (ms: number, signal: AbortSignal) => {
    sleeps.push(ms);
    return new Promise<void>((resolve) => {
      if (signal.aborted) return resolve();
      setTimeout(resolve, 0);
    });
  };

  const open = (extra: { signal?: AbortSignal; idleMs?: number } = {}) =>
    openMessageStream({
      url: "http://api.test/v1/conversations/stream",
      getToken: () => token,
      refreshToken: refresh,
      onEvent: (e) => events.push(e),
      onStatus: (s) => statuses.push(s),
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleep,
      ...extra,
    });
  const authOf = (call: number) => new Headers((fetchMock.mock.calls[call] as [string, RequestInit])[1].headers).get("authorization");

  beforeEach(() => {
    token = "t1";
    events.length = 0;
    statuses.length = 0;
    sleeps.length = 0;
    refresh.mockReset();
    fetchMock = vi.fn();
  });
  afterEach(() => vi.useRealTimers());

  it("sends the bearer token and delivers message events, ignoring heartbeats", async () => {
    const hold = new AbortController();
    fetchMock.mockResolvedValueOnce(sseResponse([": ping\n\n", frame("message", msg("m1")), ": ping\n\n", frame("message", msg("m2"))], hold.signal));
    const close = open();
    await vi.waitFor(() => expect(events.map((e) => e.message.id)).toEqual(["m1", "m2"]));
    expect(authOf(0)).toBe("Bearer t1");
    expect(statuses).toContain("live");
    close();
    hold.abort();
  });

  it("on `expired` refreshes the token and reconnects with it", async () => {
    refresh.mockImplementation(async () => (token = "t2"));
    const hold = new AbortController();
    fetchMock.mockResolvedValueOnce(sseResponse([frame("message", msg("m1")), frame("expired", {})])).mockResolvedValueOnce(sseResponse([frame("message", msg("m2"))], hold.signal));
    const close = open();
    await vi.waitFor(() => expect(events.map((e) => e.message.id)).toEqual(["m1", "m2"]));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(authOf(1)).toBe("Bearer t2");
    expect(sleeps).toEqual([]);
    close();
    hold.abort();
  });

  it("on `revoked` with the session gone, stops and does not reconnect", async () => {
    refresh.mockResolvedValue(null);
    fetchMock.mockResolvedValueOnce(sseResponse([frame("revoked", {})]));
    open();
    await vi.waitFor(() => expect(statuses[statuses.length - 1]).toBe("stopped"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("backs off 1, 2, 4, 8, 16, then 30 seconds at most while the network fails, and reports down", async () => {
    fetchMock.mockRejectedValue(new TypeError("network"));
    const ctl = new AbortController();
    open({ signal: ctl.signal });
    await vi.waitFor(() => expect(sleeps.length).toBeGreaterThanOrEqual(7));
    ctl.abort();
    expect(sleeps.slice(0, 7)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    expect(statuses).toContain("down");
  });

  it("starts the backoff again after a connection that worked", async () => {
    const hold = new AbortController();
    fetchMock
      .mockRejectedValueOnce(new TypeError("network"))
      .mockRejectedValueOnce(new TypeError("network"))
      .mockResolvedValueOnce(sseResponse([frame("message", msg("m1"))])) // opens, then drops without an event
      .mockRejectedValueOnce(new TypeError("network"))
      .mockResolvedValue(sseResponse([], hold.signal));
    const close = open();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(5));
    expect(sleeps.slice(0, 4)).toEqual([1000, 2000, 1000, 2000]);
    close();
    hold.abort();
  });

  it("refreshes on a 401, and stops when the session is gone", async () => {
    refresh.mockResolvedValue(null);
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    open();
    await vi.waitFor(() => expect(statuses[statuses.length - 1]).toBe("stopped"));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks for a token first when there is none", async () => {
    token = null;
    refresh.mockImplementation(async () => (token = "fresh"));
    const hold = new AbortController();
    fetchMock.mockResolvedValueOnce(sseResponse([], hold.signal));
    const close = open();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(authOf(0)).toBe("Bearer fresh");
    close();
    hold.abort();
  });

  it("the closer aborts the request and ends the loop for good", async () => {
    let seen: AbortSignal | undefined;
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      seen = init.signal as AbortSignal;
      return sseResponse([], seen);
    });
    const close = open();
    await vi.waitFor(() => expect(seen).toBeDefined());
    close();
    expect(seen?.aborted).toBe(true);
    await vi.waitFor(() => expect(statuses[statuses.length - 1]).toBe("stopped"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats a stream that goes silent for too long as dropped", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const hold = new AbortController();
    fetchMock.mockImplementationOnce(async (_u: string, init: RequestInit) => sseResponse([], init.signal as AbortSignal)).mockResolvedValue(sseResponse([], hold.signal));
    const close = open({ idleMs: 60_000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses).toContain("live");
    await vi.advanceTimersByTimeAsync(60_001);
    expect(statuses).toContain("down");
    close();
    hold.abort();
  });
});
