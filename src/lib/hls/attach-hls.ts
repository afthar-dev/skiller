export type HlsAttachment = {
  /** Detaches the picture and frees the player: buffers, workers and the network. The element can be given a new source afterwards. */
  destroy(): void;
};

type Options = {
  /** Seconds to start at; leave out to start at the beginning. */
  startAt?: number;
  /** Cancels an attach that has not finished loading hls.js: nothing is created and `attachHls` resolves null. */
  signal?: AbortSignal;
  /** Overrides for the hls.js config. */
  config?: Record<string, unknown>;
  /** The manifest is parsed (hls.js) or the metadata is loaded (native HLS): the element can play. */
  onReady?: () => void;
  /** hls.js gave up on the stream. Recoverable errors are handled here first (one reload for a network error, media errors recovered). */
  onFatal?: () => void;
  /** A manifest segment request was refused (401 or 403): for signed streams that want a fresh URL. */
  onDenied?: () => void;
  /** Segments are arriving again after trouble. */
  onHealthy?: () => void;
  /** Neither hls.js nor native HLS works in this browser. */
  onUnsupported?: () => void;
};

/**
 * Plays an HLS manifest in a video element: hls.js where the browser supports it (loaded on demand), native HLS otherwise (Safari).
 * Returns what to destroy when the element should let go of the stream, or null when nothing was attached.
 */
export async function attachHls(video: HTMLVideoElement, url: string, options: Options = {}): Promise<HlsAttachment | null> {
  const { default: Hls } = await import("hls.js");
  if (options.signal?.aborted) return null;

  if (Hls.isSupported()) {
    let retriedNetwork = false;
    const hls = new Hls({ startPosition: options.startAt && options.startAt > 0 ? options.startAt : -1, ...options.config });
    hls.on(Hls.Events.MANIFEST_PARSED, () => options.onReady?.());
    hls.on(Hls.Events.FRAG_LOADED, () => {
      retriedNetwork = false;
      options.onHealthy?.();
    });
    hls.on(Hls.Events.ERROR, (_event, data) => {
      const code = data.response?.code;
      if (code === 401 || code === 403) {
        options.onDenied?.();
        return;
      }
      if (!data.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !retriedNetwork) {
        retriedNetwork = true;
        hls.startLoad();
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        hls.recoverMediaError();
      } else {
        options.onFatal?.();
      }
    });
    hls.loadSource(url);
    hls.attachMedia(video);
    return { destroy: () => hls.destroy() };
  }

  if (video.canPlayType("application/vnd.apple.mpegurl")) {
    const onMeta = () => {
      if (options.startAt && options.startAt > 0) video.currentTime = options.startAt;
      options.onReady?.();
    };
    const onError = () => options.onFatal?.();
    video.addEventListener("loadedmetadata", onMeta, { once: true });
    video.addEventListener("error", onError);
    video.src = url;
    return {
      destroy: () => {
        video.removeEventListener("loadedmetadata", onMeta);
        video.removeEventListener("error", onError);
        video.removeAttribute("src");
        video.load();
      },
    };
  }

  options.onUnsupported?.();
  return null;
}
