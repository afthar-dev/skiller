import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reel } from "./test-support";

const put = vi.fn();
const del = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { PUT: (...a: unknown[]) => put(...a), DELETE: (...a: unknown[]) => del(...a), POST: (...a: unknown[]) => post(...a) } };
});

import { resetEngagement, seedEngagement, shareReel, toggleEngagement, useEngagement } from "./engagement";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
const ok = (data: unknown) => ({ data, response: { status: 200 } });
const fail = () => ({ error: { error: { code: "INTERNAL", message: "m", details: null }, requestId: "r" }, response: { status: 500 } });
const likeState = (liked: boolean, likeCount: number) => ok({ liked, likeCount });

beforeEach(() => {
  put.mockReset();
  del.mockReset();
  post.mockReset();
  resetEngagement();
});
afterEach(() => vi.unstubAllGlobals());

describe("like and save", () => {
  it("shows the tap at once and the API's numbers once it settles", async () => {
    const r = reel("r1");
    const answer = deferred<unknown>();
    put.mockReturnValue(answer.promise);
    const { result } = renderHook(() => useEngagement(r));
    expect(result.current).toMatchObject({ liked: false, likeCount: 5 });

    let done!: Promise<unknown>;
    act(() => {
      done = toggleEngagement(r, "like");
    });
    expect(result.current).toMatchObject({ liked: true, likeCount: 6 });

    await act(async () => {
      answer.resolve(likeState(true, 9));
      await done;
    });
    expect(result.current).toMatchObject({ liked: true, likeCount: 9 });
    expect(put).toHaveBeenCalledWith("/v1/reels/{id}/like", { params: { path: { id: "r1" } } });
  });

  it("puts the last confirmed state back when the request fails, and says what failed", async () => {
    const r = reel("r1", { savedByMe: false });
    put.mockResolvedValue(fail());
    const { result } = renderHook(() => useEngagement(r));
    let error: unknown;
    await act(async () => {
      error = await toggleEngagement(r, "save");
    });
    expect(error).toBeTruthy();
    expect(result.current).toMatchObject({ saved: false, saveCount: 1 });
  });

  it("rolls back a failed unlike to liked", async () => {
    const r = reel("r1", { likedByMe: true });
    del.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useEngagement(r));
    await act(async () => {
      await toggleEngagement(r, "like").catch(() => undefined);
    });
    expect(result.current).toMatchObject({ liked: true, likeCount: 5 });
  });

  it("ends in the state of the last tap after a burst, with as few requests as it can", async () => {
    const r = reel("r1");
    const first = deferred<unknown>();
    put.mockReturnValueOnce(first.promise);
    const { result } = renderHook(() => useEngagement(r));
    let all!: Promise<unknown>;
    act(() => {
      all = toggleEngagement(r, "like"); // like
      void toggleEngagement(r, "like"); // unlike
      void toggleEngagement(r, "like"); // like
    });
    expect(result.current.liked).toBe(true);
    await act(async () => {
      first.resolve(likeState(true, 6));
      await all;
    });
    expect(put).toHaveBeenCalledTimes(1);
    expect(del).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ liked: true, likeCount: 6 });
  });

  it("sends the opposite request after the first when the burst ends on the other state", async () => {
    const r = reel("r1");
    const first = deferred<unknown>();
    put.mockReturnValueOnce(first.promise);
    del.mockResolvedValue(likeState(false, 5));
    const { result } = renderHook(() => useEngagement(r));
    let all!: Promise<unknown>;
    act(() => {
      all = toggleEngagement(r, "like");
      void toggleEngagement(r, "like");
    });
    expect(result.current.liked).toBe(false);
    await act(async () => {
      first.resolve(likeState(true, 6));
      await all;
    });
    expect(put).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ liked: false, likeCount: 5 });
  });

  it("never shows a negative counter, from a stale reel or from the API", async () => {
    const r = reel("r1", { likedByMe: true, counts: { likes: 0, comments: 0, saves: 0, shares: 0, views: 0 } });
    del.mockResolvedValue(likeState(false, -1));
    const { result } = renderHook(() => useEngagement(r));
    act(() => void toggleEngagement(r, "like"));
    expect(result.current.likeCount).toBe(0);
    await act(async () => void (await Promise.resolve()));
    expect(result.current.likeCount).toBe(0);
    expect(result.current.liked).toBe(false);
  });

  it("keeps likes and saves of one reel apart, and one reel apart from another", async () => {
    const a = reel("a");
    const b = reel("b");
    put.mockImplementation(async (path: string) => (path.endsWith("like") ? likeState(true, 6) : ok({ saved: true, saveCount: 2 })));
    const hookA = renderHook(() => useEngagement(a));
    const hookB = renderHook(() => useEngagement(b));
    await act(async () => void (await toggleEngagement(a, "save")));
    expect(hookA.result.current).toMatchObject({ saved: true, saveCount: 2, liked: false });
    expect(hookB.result.current).toMatchObject({ saved: false, saveCount: 1 });
  });

  it("takes in the viewer's own copy of a reel but never undoes a tap that is still running", async () => {
    const publicCopy = reel("r1");
    const { result } = renderHook(() => useEngagement(publicCopy));
    act(() => seedEngagement(reel("r1", { likedByMe: true })));
    expect(result.current.liked).toBe(true);

    const slow = deferred<unknown>();
    del.mockReturnValue(slow.promise);
    let done!: Promise<unknown>;
    act(() => {
      done = toggleEngagement(publicCopy, "like");
    });
    act(() => seedEngagement(reel("r1", { likedByMe: false })));
    act(() => seedEngagement(reel("r1", { likedByMe: true })));
    expect(result.current.liked).toBe(false);
    await act(async () => {
      slow.resolve(likeState(false, 4));
      await done;
    });
    expect(result.current).toMatchObject({ liked: false, likeCount: 4 });
  });
});

describe("share", () => {
  it("uses the share sheet when there is one and records the share once", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    post.mockResolvedValue(ok({ counted: true, shareCount: 3 }));
    const r = reel("r1");
    const { result } = renderHook(() => useEngagement(r));
    let outcome = "";
    await act(async () => {
      outcome = await shareReel(r);
    });
    expect(outcome).toBe("shared");
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: "http://site.test/reels/r1" }));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/v1/reels/{id}/shares", { params: { path: { id: "r1" } }, body: { channel: "other" } });
    expect(result.current.shareCount).toBe(3);
  });

  it("copies the link when the browser cannot share, and records it as a copy", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    post.mockResolvedValue(ok({ counted: true, shareCount: 1 }));
    let outcome = "";
    await act(async () => {
      outcome = await shareReel(reel("r1"));
    });
    expect(outcome).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("http://site.test/reels/r1");
    expect(post).toHaveBeenCalledWith("/v1/reels/{id}/shares", expect.objectContaining({ body: { channel: "copy_link" } }));
  });

  it("records nothing when the share sheet is dismissed or the link could not be copied", async () => {
    vi.stubGlobal("navigator", { share: vi.fn().mockRejectedValue(new DOMException("closed", "AbortError")) });
    expect(await shareReel(reel("r1"))).toBe("cancelled");
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    expect(await shareReel(reel("r1"))).toBe("failed");
    expect(post).not.toHaveBeenCalled();
  });

  it("falls back to copying when the share sheet fails for another reason", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share: vi.fn().mockRejectedValue(new Error("not allowed")), clipboard: { writeText } });
    post.mockResolvedValue(ok({ counted: false, shareCount: 0 }));
    expect(await shareReel(reel("r1"))).toBe("copied");
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("counts a tap once even when it is tapped again while the first is still going", async () => {
    const sheet = deferred<void>();
    vi.stubGlobal("navigator", { share: vi.fn().mockReturnValue(sheet.promise) });
    post.mockResolvedValue(ok({ counted: true, shareCount: 1 }));
    const r = reel("r1");
    let first!: Promise<string>;
    act(() => {
      first = shareReel(r);
    });
    expect(await shareReel(r)).toBe("busy");
    await act(async () => {
      sheet.resolve();
      await first;
    });
    expect(post).toHaveBeenCalledTimes(1);
    // A later tap is a new share.
    vi.stubGlobal("navigator", { share: vi.fn().mockResolvedValue(undefined) });
    await act(async () => void (await shareReel(r)));
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("still reports the share as done when only the count could not be recorded", async () => {
    vi.stubGlobal("navigator", { share: vi.fn().mockResolvedValue(undefined) });
    post.mockRejectedValue(new Error("offline"));
    expect(await shareReel(reel("r1"))).toBe("shared");
  });
});
