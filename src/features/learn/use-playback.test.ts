import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a) } };
});

import { usePlayback } from "./use-playback";

const T0 = new Date("2026-11-08T10:00:00Z").getTime();
const grant = (n: number, ttlMs = 10 * 60_000) => ({
  data: { manifestUrl: `https://cdn.test/m${n}.m3u8?token=t${n}`, expiresAt: new Date(T0 + ttlMs).toISOString(), watermark: "w" },
  response: { status: 200 },
});
const failure = (status: number, code: string) => ({ error: { error: { code, message: "m", details: null } }, response: { status } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(T0);
  get.mockReset();
});
afterEach(() => vi.useRealTimers());

const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("usePlayback", () => {
  it("fetches the manifest URL for the asset", async () => {
    get.mockResolvedValue(grant(1));
    const { result } = renderHook(() => usePlayback("asset-1"));
    expect(result.current.manifestUrl).toBeNull();
    await flush();
    expect(get).toHaveBeenCalledWith("/v1/media/{id}/playback", { params: { path: { id: "asset-1" } } });
    expect(result.current.manifestUrl).toContain("m1.m3u8");
    expect(result.current.error).toBeNull();
  });

  it("refetches 60 s before expiresAt and hands out the new URL", async () => {
    get.mockResolvedValueOnce(grant(1)).mockResolvedValueOnce(grant(2, 20 * 60_000));
    const { result } = renderHook(() => usePlayback("asset-1"));
    await flush();
    await advance(8 * 60_000 + 59_000);
    expect(get).toHaveBeenCalledTimes(1);
    await advance(1_000);
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current.manifestUrl).toContain("m2.m3u8");
  });

  it("keeps the old URL when a scheduled refetch fails on the network, and tries again", async () => {
    get.mockResolvedValueOnce(grant(1)).mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(grant(3, 20 * 60_000));
    const { result } = renderHook(() => usePlayback("asset-1"));
    await flush();
    await advance(9 * 60_000);
    expect(result.current.error).toBeNull();
    expect(result.current.manifestUrl).toContain("m1.m3u8");
    await advance(10_000);
    expect(result.current.manifestUrl).toContain("m3.m3u8");
  });

  it("refetches once when the gate refuses the token, and shows an error when it refuses again", async () => {
    get.mockResolvedValueOnce(grant(1)).mockResolvedValueOnce(grant(2)).mockResolvedValueOnce(grant(3));
    const { result } = renderHook(() => usePlayback("asset-1"));
    await flush();
    await act(() => result.current.onDenied());
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current.manifestUrl).toContain("m2.m3u8");
    expect(result.current.error).toBeNull();
    await act(() => result.current.onDenied());
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current.error).toMatchObject({ status: 403 });
  });

  it("may retry again after playback worked on the new token", async () => {
    get.mockResolvedValue(grant(1));
    const { result } = renderHook(() => usePlayback("asset-1"));
    await flush();
    await act(() => result.current.onDenied());
    act(() => result.current.onHealthy());
    await act(() => result.current.onDenied());
    expect(get).toHaveBeenCalledTimes(3);
    expect(result.current.error).toBeNull();
  });

  it("shows an error when the API refuses the grant (no longer entitled)", async () => {
    get.mockResolvedValue(failure(403, "COURSE_NOT_ENROLLED"));
    const { result } = renderHook(() => usePlayback("asset-1"));
    await flush();
    expect(result.current.manifestUrl).toBeNull();
    expect(result.current.error).toMatchObject({ status: 403, code: "COURSE_NOT_ENROLLED" });
  });

  it("refresh() fetches again on demand", async () => {
    get.mockResolvedValueOnce(grant(1)).mockResolvedValueOnce(grant(2));
    const { result } = renderHook(() => usePlayback("asset-1"));
    await flush();
    await act(() => result.current.refresh());
    expect(result.current.manifestUrl).toContain("m2.m3u8");
  });

  it("stops its timer on unmount", async () => {
    get.mockResolvedValue(grant(1));
    const { unmount } = renderHook(() => usePlayback("asset-1"));
    await flush();
    unmount();
    await advance(20 * 60_000);
    expect(get).toHaveBeenCalledTimes(1);
  });
});
