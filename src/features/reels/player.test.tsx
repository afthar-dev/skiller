import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hls = vi.hoisted(() => {
  type Handler = (event: string, data: unknown) => void;
  const instances: Array<{ handlers: Record<string, Handler>; loadSource: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }> = [];
  class FakeHls {
    static isSupported = () => true;
    static Events = { MANIFEST_PARSED: "hlsManifestParsed", FRAG_LOADED: "hlsFragLoaded", ERROR: "hlsError" };
    static ErrorTypes = { NETWORK_ERROR: "networkError", MEDIA_ERROR: "mediaError" };
    handlers: Record<string, Handler> = {};
    loadSource = vi.fn();
    attachMedia = vi.fn();
    destroy = vi.fn();
    startLoad = vi.fn();
    recoverMediaError = vi.fn();
    constructor() {
      instances.push(this);
    }
    on(event: string, handler: Handler) {
      this.handlers[event] = handler;
    }
  }
  return { FakeHls, instances };
});
vi.mock("hls.js", () => ({ default: hls.FakeHls }));

const beacon = vi.hoisted(() => ({ onPlay: vi.fn(), onPause: vi.fn(), onWaiting: vi.fn() }));
vi.mock("./use-view-beacon", () => ({ useViewBeacon: () => beacon }));

import { Player } from "./player";
import { getReelMuted, setReelMuted } from "./use-reel-playback";

type Observer = { callback: IntersectionObserverCallback; target: Element | null };
const observers: Observer[] = [];
let reduced = false;
const play = vi.fn(() => Promise.resolve());
const pause = vi.fn();

beforeEach(() => {
  hls.instances.length = 0;
  observers.length = 0;
  reduced = false;
  play.mockClear();
  pause.mockClear();
  Object.values(beacon).forEach((f) => f.mockClear());
  setReelMuted(true);
  HTMLMediaElement.prototype.play = play;
  HTMLMediaElement.prototype.pause = pause;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      entry: Observer;
      constructor(callback: IntersectionObserverCallback) {
        this.entry = { callback, target: null };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.target = target;
      }
      unobserve() {}
      disconnect() {}
      takeRecords = () => [];
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduce") ? reduced : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => vi.unstubAllGlobals());

const reel = { id: "r1", media: { hls: "https://cdn.test/r1/hls/index.m3u8", poster: "https://cdn.test/r1/poster.jpg" } };
const other = { id: "r2", media: { hls: "https://cdn.test/r2/hls/index.m3u8", poster: null } };

/** Reports how much of the n-th player is on screen. */
const see = (n: number, ratio: number) =>
  act(() => {
    const o = observers[n];
    o.callback([{ target: o.target!, intersectionRatio: ratio, isIntersecting: ratio > 0 } as IntersectionObserverEntry], {} as IntersectionObserver);
  });
const parsed = () => act(() => hls.instances.at(-1)!.handlers[hls.FakeHls.Events.MANIFEST_PARSED]("", {}));

describe("Player", () => {
  it("does not load or play below 60% visible", async () => {
    render(<Player reel={reel} />);
    see(0, 0.5);
    await act(async () => undefined);
    expect(hls.instances).toHaveLength(0);
    expect(play).not.toHaveBeenCalled();
  });

  it("loads and plays once 60% is visible", async () => {
    render(<Player reel={reel} />);
    see(0, 0.6);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    expect(hls.instances[0].loadSource).toHaveBeenCalledWith(reel.media.hls);
    parsed();
    expect(play).toHaveBeenCalled();
  });

  it("pauses off-screen and releases the hls instance", async () => {
    render(<Player reel={reel} />);
    see(0, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    parsed();
    see(0, 0.2);
    expect(pause).toHaveBeenCalled();
    expect(hls.instances[0].destroy).toHaveBeenCalledTimes(1);
    expect(beacon.onPause).toHaveBeenCalled();
    // Back on screen: a new instance.
    see(0, 0.9);
    await waitFor(() => expect(hls.instances).toHaveLength(2));
    expect(hls.instances[1].destroy).not.toHaveBeenCalled();
  });

  it("releases the hls instance when it unmounts", async () => {
    const { unmount } = render(<Player reel={reel} />);
    see(0, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    unmount();
    expect(hls.instances[0].destroy).toHaveBeenCalledTimes(1);
  });

  it("a preloaded reel loads but does not play", async () => {
    render(<Player reel={reel} preload />);
    see(0, 0);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    parsed();
    expect(play).not.toHaveBeenCalled();
    // And lets go again when it is no longer next.
  });

  it("only the reel on screen plays among several", async () => {
    render(
      <>
        <Player reel={reel} />
        <Player reel={other} />
      </>,
    );
    see(0, 1);
    see(1, 0);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    expect(hls.instances[0].loadSource).toHaveBeenCalledWith(reel.media.hls);
    see(0, 0);
    see(1, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(2));
    expect(hls.instances[0].destroy).toHaveBeenCalled();
    expect(hls.instances[1].loadSource).toHaveBeenCalledWith(other.media.hls);
    expect(hls.instances[1].destroy).not.toHaveBeenCalled();
  });

  it("starts muted, and unmuting once applies to every reel for the session", async () => {
    render(
      <>
        <Player reel={reel} />
        <Player reel={other} />
      </>,
    );
    const videos = document.querySelectorAll("video");
    expect(videos[0].muted).toBe(true);
    expect(videos[1].muted).toBe(true);
    fireEvent.click(screen.getAllByRole("button", { name: "Unmute" })[0]);
    expect(videos[0].muted).toBe(false);
    expect(videos[1].muted).toBe(false);
    expect(screen.getAllByRole("button", { name: "Mute" })).toHaveLength(2);
  });

  it("a new player opens with the session's mute choice", () => {
    setReelMuted(false);
    render(<Player reel={reel} />);
    expect(document.querySelector("video")!.muted).toBe(false);
  });

  it("starts the watch clock on playing, not on play, and stops it on pause, waiting and stalled", () => {
    render(<Player reel={reel} />);
    const video = document.querySelector("video")!;
    beacon.onPause.mockClear();
    fireEvent.play(video);
    expect(beacon.onPlay).not.toHaveBeenCalled();
    fireEvent.playing(video);
    expect(beacon.onPlay).toHaveBeenCalledTimes(1);
    fireEvent.waiting(video);
    fireEvent.stalled(video);
    expect(beacon.onWaiting).toHaveBeenCalledTimes(2);
    fireEvent.pause(video);
    expect(beacon.onPause).toHaveBeenCalledTimes(1);
  });

  it("with reduced motion nothing autoplays; a tap on Play starts it", async () => {
    reduced = true;
    render(<Player reel={reel} />);
    see(0, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    parsed();
    expect(play).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("a tap pauses, and a tap plays again", async () => {
    render(<Player reel={reel} />);
    see(0, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    parsed();
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "paused", { configurable: true, value: false });
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(pause).toHaveBeenCalled();
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    play.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(play).toHaveBeenCalled();
  });

  it("ignores an AbortError from play(): the member's unmute stays", async () => {
    setReelMuted(false);
    play.mockImplementationOnce(() => Promise.reject(new DOMException("interrupted by a call to pause()", "AbortError")));
    render(<Player reel={reel} />);
    see(0, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    parsed();
    await act(async () => undefined);
    expect(getReelMuted()).toBe(false);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("falls back to muted and retries play() once when sound is refused", async () => {
    setReelMuted(false);
    play.mockImplementationOnce(() => Promise.reject(new DOMException("needs a gesture", "NotAllowedError")));
    render(<Player reel={reel} />);
    see(0, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    parsed();
    await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    expect(getReelMuted()).toBe(true);
    expect(document.querySelector("video")!.muted).toBe(true);
  });

  it("does not flip the mute for other rejections", async () => {
    setReelMuted(false);
    play.mockImplementationOnce(() => Promise.reject(new DOMException("nope", "NotSupportedError")));
    render(<Player reel={reel} />);
    see(0, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    parsed();
    await act(async () => undefined);
    expect(getReelMuted()).toBe(false);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("retries a refused play() only once", async () => {
    setReelMuted(false);
    play.mockImplementationOnce(() => Promise.reject(new DOMException("no", "NotAllowedError")));
    play.mockImplementationOnce(() => Promise.reject(new DOMException("no", "NotAllowedError")));
    render(<Player reel={reel} />);
    see(0, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    parsed();
    await act(async () => undefined);
    await act(async () => undefined);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("shows a message and no video source for a reel that is not ready", () => {
    render(<Player reel={{ id: "r3", media: null }} />);
    see(0, 1);
    expect(screen.getByText(/still processing|not available/i)).toBeInTheDocument();
    expect(hls.instances).toHaveLength(0);
  });

  it("offers Retry when the stream fails for good, and loads it again", async () => {
    render(<Player reel={reel} />);
    see(0, 1);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    const { ERROR } = hls.FakeHls.Events;
    act(() => hls.instances[0].handlers[ERROR](ERROR, { fatal: true, type: "otherError" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(hls.instances[0].destroy).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(hls.instances).toHaveLength(2));
  });
});
