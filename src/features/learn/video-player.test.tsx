import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hls = vi.hoisted(() => {
  type Handler = (event: string, data: unknown) => void;
  const instances: Array<{
    config: Record<string, unknown>;
    handlers: Record<string, Handler>;
    loadSource: ReturnType<typeof vi.fn>;
    attachMedia: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
    startLoad: ReturnType<typeof vi.fn>;
    recoverMediaError: ReturnType<typeof vi.fn>;
  }> = [];
  class FakeHls {
    static supported = true;
    static isSupported = () => FakeHls.supported;
    static Events = { MANIFEST_PARSED: "hlsManifestParsed", FRAG_LOADED: "hlsFragLoaded", ERROR: "hlsError" };
    static ErrorTypes = { NETWORK_ERROR: "networkError", MEDIA_ERROR: "mediaError" };
    config: Record<string, unknown>;
    handlers: Record<string, Handler> = {};
    loadSource = vi.fn();
    attachMedia = vi.fn();
    destroy = vi.fn();
    startLoad = vi.fn();
    recoverMediaError = vi.fn();
    constructor(config: Record<string, unknown>) {
      this.config = config;
      instances.push(this);
    }
    on(event: string, handler: Handler) {
      this.handlers[event] = handler;
    }
  }
  return { FakeHls, instances };
});
vi.mock("hls.js", () => ({ default: hls.FakeHls }));

const playback = vi.hoisted(() => ({
  value: { manifestUrl: null as string | null, watermark: "ada@example.com" as string | null, error: null as unknown, refresh: vi.fn(), onDenied: vi.fn(() => Promise.resolve()), onHealthy: vi.fn() },
}));
vi.mock("./use-playback", () => ({ usePlayback: () => playback.value }));

const beat = vi.hoisted(() => ({ onPlay: vi.fn(), onPause: vi.fn(), onSeeked: vi.fn(), onEnded: vi.fn() }));
vi.mock("./use-heartbeat", () => ({ useHeartbeat: () => beat }));

import { VideoPlayer, resumePosition } from "./video-player";

let time = 0;
let paused = true;
const play = vi.fn(() => Promise.resolve());

beforeEach(() => {
  hls.instances.length = 0;
  hls.FakeHls.supported = true;
  time = 0;
  paused = true;
  play.mockClear();
  Object.values(beat).forEach((f) => f.mockClear());
  [playback.value.refresh, playback.value.onDenied, playback.value.onHealthy].forEach((f) => f.mockClear());
  playback.value.manifestUrl = "https://cdn.test/m1.m3u8?token=t1";
  playback.value.error = null;
  Object.defineProperty(HTMLMediaElement.prototype, "currentTime", { configurable: true, get: () => time, set: (v: number) => void (time = v) });
  Object.defineProperty(HTMLMediaElement.prototype, "paused", { configurable: true, get: () => paused });
  HTMLMediaElement.prototype.play = play;
});
afterEach(() => vi.restoreAllMocks());

const props = { lessonId: "l1", assetId: "a1", startAt: 120, track: true };

describe("VideoPlayer", () => {
  it("loads the manifest with hls.js and resumes at the API's position", async () => {
    render(<VideoPlayer {...props} />);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    expect(hls.instances[0].config).toMatchObject({ startPosition: 120 });
    expect(hls.instances[0].loadSource).toHaveBeenCalledWith("https://cdn.test/m1.m3u8?token=t1");
    expect(hls.instances[0].attachMedia).toHaveBeenCalledWith(document.querySelector("video"));
  });

  it("swaps the source when the token is renewed, keeping currentTime and playing state", async () => {
    const { rerender } = render(<VideoPlayer {...props} />);
    await waitFor(() => expect(hls.instances).toHaveLength(1));

    time = 1830;
    paused = false;
    playback.value = { ...playback.value, manifestUrl: "https://cdn.test/m2.m3u8?token=t2" };
    rerender(<VideoPlayer {...props} />);

    await waitFor(() => expect(hls.instances).toHaveLength(2));
    expect(hls.instances[0].destroy).toHaveBeenCalled();
    expect(hls.instances[1].config).toMatchObject({ startPosition: 1830 });
    expect(hls.instances[1].loadSource).toHaveBeenCalledWith("https://cdn.test/m2.m3u8?token=t2");

    // Once the new manifest is parsed, playback goes on where it was.
    hls.instances[1].handlers[hls.FakeHls.Events.MANIFEST_PARSED]("", {});
    expect(play).toHaveBeenCalled();
  });

  it("does not start playing after a swap when the learner had paused", async () => {
    const { rerender } = render(<VideoPlayer {...props} />);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    time = 500;
    paused = true;
    playback.value = { ...playback.value, manifestUrl: "https://cdn.test/m2.m3u8" };
    rerender(<VideoPlayer {...props} />);
    await waitFor(() => expect(hls.instances).toHaveLength(2));
    hls.instances[1].handlers[hls.FakeHls.Events.MANIFEST_PARSED]("", {});
    expect(play).not.toHaveBeenCalled();
  });

  it("tells the playback hook when the gate answers 403, and when playback is healthy", async () => {
    render(<VideoPlayer {...props} />);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    const { ERROR, FRAG_LOADED } = hls.FakeHls.Events;
    act(() => hls.instances[0].handlers[ERROR](ERROR, { fatal: true, type: "networkError", response: { code: 403 } }));
    expect(playback.value.onDenied).toHaveBeenCalledTimes(1);
    act(() => hls.instances[0].handlers[FRAG_LOADED](FRAG_LOADED, {}));
    expect(playback.value.onHealthy).toHaveBeenCalled();
  });

  it("shows ErrorState when playback fails, and retries from it", async () => {
    playback.value = { ...playback.value, manifestUrl: null, error: Object.assign(new Error("denied"), { status: 403, code: "FORBIDDEN" }) };
    render(<VideoPlayer {...props} />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    screen.getByRole("button", { name: "Retry" }).click();
    expect(playback.value.refresh).toHaveBeenCalled();
  });

  it("recovers when Retry is pressed after a fatal playback error: the video returns and loads the new manifest", async () => {
    playback.value.refresh.mockImplementation(async () => {
      playback.value = { ...playback.value, manifestUrl: "https://cdn.test/m2.m3u8?token=t2" };
    });
    render(<VideoPlayer {...props} />);
    await waitFor(() => expect(hls.instances).toHaveLength(1));
    const { ERROR } = hls.FakeHls.Events;
    act(() => hls.instances[0].handlers[ERROR](ERROR, { fatal: true, type: "otherError" }));
    expect(screen.getByText("The video stopped loading.")).toBeInTheDocument();
    expect(document.querySelector("video")).toBeNull();

    await act(async () => screen.getByRole("button", { name: "Retry" }).click());
    await waitFor(() => expect(document.querySelector("video")).not.toBeNull());
    await waitFor(() => expect(hls.instances.at(-1)?.loadSource).toHaveBeenCalledWith("https://cdn.test/m2.m3u8?token=t2"));
    expect(hls.instances.at(-1)?.attachMedia).toHaveBeenCalledWith(document.querySelector("video"));
    expect(screen.queryByText("The video stopped loading.")).not.toBeInTheDocument();
  });

  it("reports play, pause, seek end and end to the heartbeat when progress is tracked", async () => {
    render(<VideoPlayer {...props} />);
    const video = document.querySelector("video") as HTMLVideoElement;
    act(() => {
      video.dispatchEvent(new Event("play"));
      video.dispatchEvent(new Event("pause"));
      video.dispatchEvent(new Event("seeked"));
      video.dispatchEvent(new Event("ended"));
    });
    expect(beat.onPlay).toHaveBeenCalled();
    expect(beat.onPause).toHaveBeenCalled();
    expect(beat.onSeeked).toHaveBeenCalled();
    expect(beat.onEnded).toHaveBeenCalled();
  });

  it("sends no heartbeats for a preview", async () => {
    render(<VideoPlayer {...props} track={false} />);
    const video = document.querySelector("video") as HTMLVideoElement;
    act(() => void video.dispatchEvent(new Event("play")));
    expect(beat.onPlay).not.toHaveBeenCalled();
  });

  it("shows the watermark text over the picture", () => {
    render(<VideoPlayer {...props} />);
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
  });

  it("falls back to native HLS where hls.js is not supported", async () => {
    hls.FakeHls.supported = false;
    vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("maybe");
    render(<VideoPlayer {...props} />);
    const video = document.querySelector("video") as HTMLVideoElement;
    await waitFor(() => expect(video.getAttribute("src")).toBe("https://cdn.test/m1.m3u8?token=t1"));
    expect(hls.instances).toHaveLength(0);
    video.dispatchEvent(new Event("loadedmetadata"));
    expect(time).toBe(120);
  });
});

describe("resumePosition", () => {
  it("resumes where the learner was, and starts over for a finished or nearly finished video", () => {
    expect(resumePosition(95, 600, false)).toBe(95);
    expect(resumePosition(0, 600, false)).toBe(0);
    expect(resumePosition(595, 600, false)).toBe(0);
    expect(resumePosition(560, 600, true)).toBe(0);
    expect(resumePosition(95, null, false)).toBe(95);
  });
});
