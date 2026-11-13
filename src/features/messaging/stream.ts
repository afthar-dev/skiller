import type { MessageStreamEvent } from "./types";

/**
 * The live message stream, `GET /v1/conversations/stream`, read with fetch and the bearer token (the browser's EventSource cannot send the
 * header). The OpenAPI document cannot type server-sent events, so the data of a `message` event is typed by hand as `MessageStreamEvent`.
 */

export type StreamStatus = "connecting" | "live" | "down" | "stopped";

export type SseFrame = { event: string; data: string };

/** Turns bytes into SSE frames. Frames may be split anywhere across chunks; comment lines (the heartbeat) are dropped. */
export function createSseParser(onFrame: (frame: SseFrame) => void): { push(chunk: Uint8Array): void } {
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "";
  let data: string[] = [];

  function line(text: string): void {
    if (text === "") {
      if (data.length > 0) onFrame({ event: event || "message", data: data.join("\n") });
      event = "";
      data = [];
      return;
    }
    if (text.startsWith(":")) return; // heartbeat or other comment
    const colon = text.indexOf(":");
    const field = colon === -1 ? text : text.slice(0, colon);
    let value = colon === -1 ? "" : text.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }

  return {
    push(chunk) {
      buffer += decoder.decode(chunk, { stream: true });
      let end: number;
      while ((end = buffer.search(/\r\n|\n|\r/)) !== -1) {
        // A lone "\r" at the very end may be the first half of "\r\n": wait for the next chunk.
        if (buffer[end] === "\r" && end === buffer.length - 1) break;
        const length = buffer.startsWith("\r\n", end) ? 2 : 1;
        line(buffer.slice(0, end));
        buffer = buffer.slice(end + length);
      }
    },
  };
}

export type OpenStreamOptions = {
  url: string;
  /** The access token held right now, or null. */
  getToken: () => string | null;
  /**
   * Gets a fresh access token (the single-flight refresh). Null means the session is gone: the stream stops for good. A throw (network, 5xx, a
   * lost cross-tab race) is only a failed connection: the stream backs off and tries again.
   */
  refreshToken: () => Promise<string | null>;
  onEvent: (event: MessageStreamEvent) => void;
  onStatus?: (status: StreamStatus) => void;
  signal?: AbortSignal;
  /** No bytes at all (not even the 25 s heartbeat) for this long means the connection is dead. */
  idleMs?: number;
  /** A connection that closes sooner than this after opening does not reset the back-off (a tab evicted and reconnecting in a loop). */
  minLiveMs?: number;
  now?: () => number;
  /** The loop ended by itself (the session is gone, or another tab replaced this stream), not through the closer. */
  onEnd?: () => void;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
};

export const BACKOFF_MS = [1000, 2000, 4000, 8000, 16000, 30000];
export const backoffFor = (failures: number): number => BACKOFF_MS[Math.min(failures, BACKOFF_MS.length - 1)];

const defaultSleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });

type End = "expired" | "revoked" | "replaced" | "closed";

/**
 * Opens the stream and keeps it open: `expired`/`revoked` refresh the token and reconnect at once; a failed or dropped connection waits 1, 2,
 * 4, 8, 16, then 30 seconds before trying again (reset by a connection that stayed up for a while). A refresh that throws counts as a failed
 * connection. When the session is gone (refresh says null) or the server says `replaced` (another tab took the slot) it stops for good.
 * Returns the closer; closing aborts the request and ends the loop.
 */
export function openMessageStream(options: OpenStreamOptions): () => void {
  const { url, getToken, refreshToken, onEvent, onStatus, idleMs = 70_000, minLiveMs = 30_000, now = Date.now, fetchImpl, sleep = defaultSleep } = options;
  const outer = new AbortController();
  const stop = () => outer.abort();
  options.signal?.addEventListener("abort", stop);
  if (options.signal?.aborted) outer.abort();
  let status: StreamStatus | null = null;
  const report = (next: StreamStatus) => {
    if (status === next) return;
    status = next;
    onStatus?.(next);
  };

  async function read(response: Response, signal: AbortSignal, ping: () => void): Promise<End> {
    let end: End = "closed";
    const parser = createSseParser((frame) => {
      if (frame.event === "message") {
        try {
          onEvent(JSON.parse(frame.data) as MessageStreamEvent);
        } catch {
          // A frame that is not JSON is not ours; skip it.
        }
      } else if (frame.event === "expired" || frame.event === "revoked" || frame.event === "replaced") end = frame.event;
    });
    const reader = response.body!.getReader();
    signal.addEventListener("abort", () => void reader.cancel().catch(() => undefined));
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return end;
      ping();
      parser.push(value);
      if (end !== "closed") {
        void reader.cancel().catch(() => undefined);
        return end;
      }
    }
  }

  /** The refreshed token, null when the session is gone, or "failed" when the refresh itself did not work (try again later). */
  async function refresh(): Promise<string | null | "failed"> {
    try {
      return await refreshToken();
    } catch {
      return "failed";
    }
  }

  async function run(): Promise<void> {
    const doFetch = fetchImpl ?? ((input: string, init?: RequestInit) => globalThis.fetch(input, init));
    let failures = 0;
    let authFailures = 0;
    while (!outer.signal.aborted) {
      let token = getToken();
      let retryLater = false;
      let upSince: number | null = null;
      if (!token) {
        const fresh = await refresh();
        if (fresh === null) return;
        if (fresh === "failed") retryLater = true;
        else token = fresh;
      }
      if (!retryLater) {
        report("connecting");
        const connection = new AbortController();
        const abortConnection = () => connection.abort();
        outer.signal.addEventListener("abort", abortConnection);
        let idle: ReturnType<typeof setTimeout> | undefined;
        const ping = () => {
          clearTimeout(idle);
          idle = setTimeout(abortConnection, idleMs);
        };
        try {
          ping(); // the wait for response headers is covered too: a black-holed connection is dropped like a silent one
          const response = await doFetch(url, { headers: { authorization: `Bearer ${token}`, accept: "text/event-stream" }, cache: "no-store", signal: connection.signal });
          if (response.status === 401) {
            const fresh = await refresh();
            if (fresh === null) return;
            if (fresh === "failed") retryLater = true;
            else {
              if (++authFailures > 1) await sleep(backoffFor(failures++), outer.signal);
              continue;
            }
          } else {
            if (!response.ok || !response.body) throw new Error(`stream ${response.status}`);
            authFailures = 0;
            upSince = now();
            report("live");
            ping();
            const end = await read(response, connection.signal, ping);
            if (upSince !== null && now() - upSince >= minLiveMs) failures = 0;
            if (end === "replaced") return; // another tab holds the stream now: stay off in this one (the thread polls)
            if (end === "expired" || end === "revoked") {
              const fresh = await refresh();
              if (fresh === null) return; // signed out (or revoked for good): do not reconnect
              if (fresh !== "failed") continue;
              retryLater = true;
            }
            if (outer.signal.aborted) return;
          }
        } catch {
          if (outer.signal.aborted) return;
          if (upSince !== null && now() - upSince >= minLiveMs) failures = 0;
        } finally {
          clearTimeout(idle);
          outer.signal.removeEventListener("abort", abortConnection);
        }
      }
      // Dropped or failed: tell the thread to poll, wait, try again.
      report("down");
      await sleep(backoffFor(failures++), outer.signal);
    }
  }

  void run().finally(() => {
    options.signal?.removeEventListener("abort", stop);
    report("stopped");
    if (!outer.signal.aborted) options.onEnd?.();
  });
  return stop;
}
