import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
vi.mock("@/lib/api", () => ({ api: { POST: (...a: unknown[]) => post(...a) } }));

import { resetViewBeacons, useViewBeacon } from "./use-view-beacon";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(new Date("2026-11-13T10:00:00Z"));
  resetViewBeacons();
  post.mockReset();
  post.mockResolvedValue({ response: { status: 202 } });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const sent = () => post.mock.calls.map((c) => (c[1] as { body: { watchedSec: number } }).body.watchedSec);

describe("useViewBeacon", () => {
  it("sends the first beacon after 3 s of watching", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(2800);
    expect(post).not.toHaveBeenCalled();
    await advance(300);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/v1/reels/{id}/views", expect.objectContaining({ params: { path: { id: "r1" } }, body: { watchedSec: 3 } }));
  });

  it("does not count time spent paused toward the 3 s", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(2000);
    act(() => result.current.onPause());
    await advance(10_000);
    act(() => result.current.onPlay());
    await advance(800);
    expect(post).not.toHaveBeenCalled();
    await advance(300);
    expect(sent()).toEqual([3]);
  });

  it("buffering never counts: a stall stops the clock until playing resumes", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(2000);
    act(() => result.current.onWaiting());
    await advance(10_000);
    expect(post).not.toHaveBeenCalled();
    act(() => result.current.onPlay());
    await advance(800);
    expect(post).not.toHaveBeenCalled();
    await advance(300);
    expect(sent()).toEqual([3]);
  });

  it("sends nothing for a pause before 3 s", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(2000);
    act(() => result.current.onPause());
    await advance(10_000);
    expect(post).not.toHaveBeenCalled();
  });

  it("sends the best seconds on pause", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(8000);
    act(() => result.current.onPause());
    expect(sent()).toEqual([3, 8]);
  });

  it("never sends twice within 5 s: an early pause waits for the gap and carries the latest seconds", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(4000); // first beacon at 3 s
    act(() => result.current.onPause()); // 4 s watched, 1 s after the last send
    expect(sent()).toEqual([3]);
    await advance(3800);
    expect(sent()).toEqual([3]);
    await advance(300);
    expect(sent()).toEqual([3, 4]);
  });

  it("does not repeat a beacon that adds nothing", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(9000);
    act(() => result.current.onPause());
    act(() => result.current.onPause());
    await advance(10_000);
    expect(sent()).toEqual([3, 9]);
  });

  it("sends on page hide with keepalive, dropping it when too early", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(4000);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(sent()).toEqual([3]);
    await advance(5000);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(sent()).toEqual([3, 9]);
    expect(post.mock.calls[1][1]).toMatchObject({ keepalive: true });
  });

  it("also sends when the tab is hidden", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(10_000);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(sent()).toEqual([3, 10]);
  });

  it("flushes on leaving while playing, waiting out the gap when it is too early", async () => {
    const { result, unmount } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(4000);
    unmount();
    expect(sent()).toEqual([3]);
    await advance(4100);
    expect(sent()).toEqual([3, 4]);
  });

  it("keeps the 5 s gap across an unmount and remount of the same reel", async () => {
    const times: number[] = [];
    post.mockImplementation(() => {
      times.push(Date.now());
      return Promise.resolve({ response: { status: 202 } });
    });
    const first = renderHook(() => useViewBeacon("r1"));
    act(() => first.result.current.onPlay());
    await advance(4000); // beacon at 3 s
    first.unmount(); // 4 s watched: the leave send waits for the gap (until 8 s)
    const second = renderHook(() => useViewBeacon("r1"));
    act(() => second.result.current.onPlay());
    await advance(3100); // t = 7.1: a fresh instance must not send 4 s after the last one
    expect(sent()).toEqual([3]);
    await advance(2000);
    expect(sent()).toEqual([3, 4]);
    times.slice(1).forEach((t, i) => expect(t - times[i]).toBeGreaterThanOrEqual(5000));
  });

  it("a hidden tab keeps the seconds that were waiting for the gap and sends them when it opens", async () => {
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(4000);
    act(() => result.current.onPause()); // 4 s, queued for t = 8
    await advance(1000);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(sent()).toEqual([3]);
    await advance(4100);
    expect(sent()).toEqual([3, 4]);
  });

  it("swallows a failed beacon", async () => {
    post.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useViewBeacon("r1"));
    act(() => result.current.onPlay());
    await advance(3100);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
