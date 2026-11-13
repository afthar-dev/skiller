"use client";

import { Play, Volume2, VolumeX } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useReelPlayback } from "./use-reel-playback";
import { useViewBeacon } from "./use-view-beacon";

export type PlayerReel = {
  id: string;
  /** HLS playlist and poster once the video is ready; null while it is still being processed. */
  media: { hls: string; poster: string | null } | null;
};

type Props = {
  reel: PlayerReel;
  /** The reel after the one on screen: its stream is loaded ahead of time, without playing. */
  preload?: boolean;
  className?: string;
};

function Message({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 p-6 text-center text-sm text-white">
      <p>{text}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/**
 * One reel's video in a 9:16 frame. Plays while at least 60% is on screen, pauses and lets go of the stream when it is not, tells the API
 * how long it was watched, and follows the session's mute choice. Tap the picture to pause or play; the corner button toggles sound.
 * Sizing comes from the parent through `className`.
 */
export function Player({ reel, preload = false, className }: Props) {
  const { videoRef, containerRef, visible, playing, muted, unsupported, failed, toggleMute, togglePlay, retry } = useReelPlayback(reel.media?.hls ?? null, preload);
  const beacon = useViewBeacon(reel.id);
  const { onPause } = beacon;

  // Off screen the clock stops even if the browser sends no pause event for a video it was told to release.
  useEffect(() => {
    if (!visible) onPause();
  }, [visible, onPause]);

  return (
    <div ref={containerRef} className={cn("relative aspect-[9/16] overflow-hidden bg-black text-white", className)}>
      {reel.media && (
        <video
          ref={videoRef}
          muted={muted}
          loop
          playsInline
          preload="none"
          poster={reel.media.poster ?? undefined}
          className="size-full object-contain"
          onPlaying={beacon.onPlay}
          onWaiting={beacon.onWaiting}
          onStalled={beacon.onWaiting}
          onPause={beacon.onPause}
        />
      )}
      {reel.media ? (
        <>
          <button
            type="button"
            onClick={togglePlay}
            data-reel-action="play"
            aria-label={playing ? "Pause" : "Play"}
            className="absolute inset-0 grid place-items-center focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
          >
            {!playing && (
              <span aria-hidden className="grid size-16 place-items-center rounded-full bg-black/55">
                <Play className="size-8" />
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={toggleMute}
            data-reel-action="mute"
            aria-label={muted ? "Unmute" : "Mute"}
            className="absolute top-3 right-3 grid size-11 place-items-center rounded-full bg-black/55 focus-visible:outline-2 focus-visible:outline-white"
          >
            {muted ? <VolumeX aria-hidden className="size-5" /> : <Volume2 aria-hidden className="size-5" />}
          </button>
        </>
      ) : (
        <Message text="This reel is still processing and not available yet." />
      )}
      {unsupported && <Message text="This browser cannot play this reel. Try another browser." />}
      {failed && <Message text="The reel stopped loading." onRetry={retry} />}
    </div>
  );
}
