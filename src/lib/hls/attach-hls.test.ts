import { afterEach, describe, expect, it, vi } from "vitest";

const hls = vi.hoisted(() => {
  const state = { supported: true, instances: [] as Array<{ destroy: ReturnType<typeof vi.fn> }> };
  class FakeHls {
    static isSupported = () => state.supported;
    static Events = { MANIFEST_PARSED: "p", FRAG_LOADED: "f", ERROR: "e" };
    static ErrorTypes = { NETWORK_ERROR: "n", MEDIA_ERROR: "m" };
    destroy = vi.fn();
    constructor() {
      state.instances.push(this);
    }
    on() {}
    loadSource() {}
    attachMedia() {}
  }
  return { FakeHls, state };
});
vi.mock("hls.js", () => ({ default: hls.FakeHls }));

import { attachHls } from "./attach-hls";

afterEach(() => {
  hls.state.supported = true;
  hls.state.instances.length = 0;
});

describe("attachHls", () => {
  it("creates nothing when cancelled before hls.js has loaded", async () => {
    const abort = new AbortController();
    const pending = attachHls(document.createElement("video"), "https://cdn.test/a.m3u8", { signal: abort.signal });
    abort.abort();
    expect(await pending).toBeNull();
    expect(hls.state.instances).toHaveLength(0);
  });

  it("uses native HLS when hls.js is not supported, and clears the source on destroy", async () => {
    hls.state.supported = false;
    const video = document.createElement("video");
    video.canPlayType = () => "maybe";
    video.load = vi.fn();
    const handle = await attachHls(video, "https://cdn.test/a.m3u8");
    expect(video.src).toBe("https://cdn.test/a.m3u8");
    handle?.destroy();
    expect(video.getAttribute("src")).toBeNull();
    expect(video.load).toHaveBeenCalled();
  });

  it("reports an unsupported browser", async () => {
    hls.state.supported = false;
    const video = document.createElement("video");
    video.canPlayType = () => "";
    const onUnsupported = vi.fn();
    expect(await attachHls(video, "https://cdn.test/a.m3u8", { onUnsupported })).toBeNull();
    expect(onUnsupported).toHaveBeenCalled();
  });
});
