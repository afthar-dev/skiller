"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import type { ProgressResult } from "./types";
import { useHeartbeat } from "./use-heartbeat";
import { usePlayback } from "./use-playback";

/** Where a video opens: where the learner stopped, or the start for a finished video or one stopped within its last 5 seconds. */
export function resumePosition(positionSec: number, durationSec: number | null, completed: boolean): number {
  if (completed || positionSec <= 0) return 0;
  if (durationSec !== null && positionSec >= durationSec - 5) return 0;
  return positionSec;
}

function PlayerMessage({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl bg-muted p-6 text-center text-sm">
      <p>{text}</p>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

type Props = {
  lessonId: string;
  assetId: string;
  /** Seconds to start at (see resumePosition). */
  startAt: number;
  /** False for a free preview: no progress is kept, so no heartbeats are sent. */
  track: boolean;
  onProgress?: (result: ProgressResult) => void;
};

/**
 * A lesson video. hls.js plays the signed manifest where the browser supports it; Safari plays HLS natively. The playback token lasts
 * 10 minutes, so when the hook hands out a new URL the source is swapped in place: same position, and playing again if it was playing.
 */
export function VideoPlayer({ lessonId, assetId, startAt, track, onProgress }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { manifestUrl, watermark, error, refresh, onDenied, onHealthy } = usePlayback(assetId);
  const beat = useHeartbeat(lessonId, () => videoRef.current?.currentTime ?? null, { onResult: onProgress });
  const resumeAt = useRef(startAt);
  const resumePlaying = useRef(false);
  const denying = useRef(false);
  const native = useRef(false);
  const [unsupported, setUnsupported] = useState(false);
  const [broken, setBroken] = useState(false);
  // Bumped by Retry: the effect below must run again even if the new grant happens to carry the same URL.
  const [attempt, setAttempt] = useState(0);

  /** Retry: bring the <video> back first (the effect needs the element), then fetch a fresh grant and load from it. */
  function retry() {
    setBroken(false);
    void Promise.resolve(refresh()).finally(() => setAttempt((n) => n + 1));
  }

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !manifestUrl) return;
    let disposed = false;
    let instance: { destroy(): void } | null = null;
    const resume = resumeAt.current;
    const resumePlay = resumePlaying.current;
    const play = () => void Promise.resolve(video.play()).catch(() => undefined);

    void (async () => {
      const { default: Hls } = await import("hls.js");
      if (disposed) return;
      setBroken(false);
      if (Hls.isSupported()) {
        native.current = false;
        let retriedNetwork = false;
        const hls = new Hls({ startPosition: resume > 0 ? resume : -1 });
        instance = hls;
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (resumePlay) play();
        });
        hls.on(Hls.Events.FRAG_LOADED, () => {
          retriedNetwork = false;
          onHealthy();
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          const code = data.response?.code;
          if (code === 401 || code === 403) {
            // The gate refused the token: ask for a new one, once at a time.
            if (denying.current) return;
            denying.current = true;
            void onDenied().finally(() => {
              denying.current = false;
            });
            return;
          }
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !retriedNetwork) {
            retriedNetwork = true;
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setBroken(true);
          }
        });
        hls.loadSource(manifestUrl);
        hls.attachMedia(video);
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        native.current = true;
        video.addEventListener(
          "loadedmetadata",
          () => {
            if (resume > 0) video.currentTime = resume;
            if (resumePlay) play();
          },
          { once: true },
        );
        video.src = manifestUrl;
      } else {
        setUnsupported(true);
      }
    })();

    return () => {
      disposed = true;
      // Remember where the picture is before the source goes: detaching resets the element to 0.
      if (video.currentTime > 0) resumeAt.current = video.currentTime;
      resumePlaying.current = !video.paused;
      instance?.destroy();
    };
  }, [manifestUrl, attempt, onDenied, onHealthy]);

  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (unsupported) return <PlayerMessage text="This browser cannot play this video. Try another browser." />;
  if (broken) return <PlayerMessage text="The video stopped loading." onRetry={retry} />;

  return (
    <div className="relative overflow-hidden rounded-xl bg-black">
      <video
        ref={videoRef}
        controls
        playsInline
        preload="metadata"
        controlsList="nodownload"
        className="aspect-video w-full"
        onPlay={track ? beat.onPlay : undefined}
        onPause={track ? beat.onPause : undefined}
        onSeeked={track ? beat.onSeeked : undefined}
        onEnded={track ? beat.onEnded : undefined}
        onTimeUpdate={(e) => {
          if (e.currentTarget.currentTime > 0) resumeAt.current = e.currentTarget.currentTime;
        }}
        onError={() => {
          // Native HLS cannot say why; the usual reason is an expired token.
          if (native.current && !denying.current) {
            denying.current = true;
            void onDenied().finally(() => {
              denying.current = false;
            });
          }
        }}
      />
      {!manifestUrl && (
        <div className="absolute inset-0 grid place-items-center text-white">
          <Loading label="Loading video" />
        </div>
      )}
      {watermark && (
        <span aria-hidden className="pointer-events-none absolute top-3 right-3 text-xs text-white/40 select-none">
          {watermark}
        </span>
      )}
    </div>
  );
}
