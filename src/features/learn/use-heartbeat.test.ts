import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const put = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { PUT: (...a: unknown[]) => put(...a) } };
});

import { useHeartbeat } from "./use-heartbeat";

const result = { positionSec: 0, watchedSec: 0, completed: false, courseProgressPct: 10 };
let position = 0;
const setup = (onResult?: (r: unknown) => void) => renderHook(() => useHeartbeat("lesson-1", () => position, { onResult }));
const positions = () => put.mock.calls.map((c) => (c[1] as { body: { positionSec: number } }).body.positionSec);
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(new Date("2026-11-08T10:00:00Z"));
  position = 0;
  put.mockReset();
  put.mockResolvedValue({ data: result, response: { status: 200 } });
});
afterEach(() => vi.useRealTimers());

describe("useHeartbeat", () => {
  it("sends a heartbeat every 15 s while playing, not while paused", async () => {
    const { result: hook } = setup();
    act(() => hook.current.onPlay());
    position = 15;
    await advance(15_000);
    position = 30;
    await advance(15_000);
    expect(put).toHaveBeenCalledTimes(2);
    expect(put).toHaveBeenLastCalledWith("/v1/learn/lessons/{id}/progress", { params: { path: { id: "lesson-1" } }, body: { positionSec: 30 } });

    act(() => hook.current.onPause());
    await advance(5_000); // the pause position goes out once the 5 s gap is over
    put.mockClear();
    await advance(60_000);
    expect(put).not.toHaveBeenCalled();
  });

  it("sends the position on pause and rounds it down to whole seconds", async () => {
    const { result: hook } = setup();
    act(() => hook.current.onPlay());
    await advance(6_000);
    position = 6.9;
    act(() => hook.current.onPause());
    expect(positions()).toEqual([6]);
  });

  it("never sends two heartbeats within 5 s, even on pause right after a tick", async () => {
    const { result: hook } = setup();
    act(() => hook.current.onPlay());
    position = 15;
    await advance(15_000);
    expect(put).toHaveBeenCalledTimes(1);

    position = 17;
    act(() => hook.current.onPause());
    expect(put).toHaveBeenCalledTimes(1);

    // The pause position is not lost: it goes out once 5 s have passed since the last one.
    position = 17;
    await advance(4_999);
    expect(put).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(put).toHaveBeenCalledTimes(2);
    expect(positions()).toEqual([15, 17]);
  });

  it("keeps every gap between sends at 5 s or more across play, seek and pause bursts", async () => {
    const sentAt: number[] = [];
    put.mockImplementation(async () => {
      sentAt.push(Date.now());
      return { data: result, response: { status: 200 } };
    });
    const { result: hook } = setup();
    for (let i = 0; i < 6; i++) {
      act(() => hook.current.onPlay());
      await advance(2_000);
      act(() => hook.current.onSeeked());
      act(() => hook.current.onPause());
      await advance(1_000);
    }
    await advance(30_000);
    expect(sentAt.length).toBeGreaterThan(1);
    for (let i = 1; i < sentAt.length; i++) expect(sentAt[i] - sentAt[i - 1]).toBeGreaterThanOrEqual(5_000);
  });

  it("sends on seek end and when the video ends", async () => {
    const { result: hook } = setup();
    position = 120;
    act(() => hook.current.onSeeked());
    expect(positions()).toEqual([120]);
    await advance(5_000);
    position = 300;
    act(() => hook.current.onEnded());
    expect(positions()).toEqual([120, 300]);
  });

  it("sends a final heartbeat on pagehide with keepalive", async () => {
    const { result: hook } = setup();
    act(() => hook.current.onPlay());
    position = 40;
    await advance(10_000);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith("/v1/learn/lessons/{id}/progress", {
      params: { path: { id: "lesson-1" } },
      body: { positionSec: 40 },
      keepalive: true,
    });
  });

  it("does not send on pagehide when it already sent within 5 s", async () => {
    const { result: hook } = setup();
    act(() => hook.current.onPlay());
    await advance(15_000);
    put.mockClear();
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(put).not.toHaveBeenCalled();
  });

  it("does nothing on pagehide for a lesson that was never played", () => {
    setup();
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(put).not.toHaveBeenCalled();
  });

  it("passes the API's progress to onResult and survives a failed send", async () => {
    const onResult = vi.fn();
    const { result: hook } = setup(onResult);
    act(() => hook.current.onPlay());
    await advance(15_000);
    expect(onResult).toHaveBeenCalledWith(result);

    put.mockRejectedValue(new TypeError("Failed to fetch"));
    await advance(15_000);
    put.mockResolvedValue({ error: { error: { code: "RATE_LIMITED", message: "m" } }, response: { status: 429 } });
    await advance(15_000);
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it("stops everything on unmount", async () => {
    const { result: hook, unmount } = setup();
    act(() => hook.current.onPlay());
    unmount();
    put.mockClear();
    await advance(60_000);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(put).not.toHaveBeenCalled();
  });
});
