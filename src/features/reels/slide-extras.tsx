"use client";

import { LikeButton, SaveButton, ShareButton } from "./actions";
import { CommentsButton } from "./comments";
import { ReelMenu } from "./reel-menu";
import type { Reel } from "./types";

/** The buttons beside a reel: over the right edge of the video on a phone, in a column next to it from 768 px. */
export function SlideExtras({ reel }: { reel: Reel }) {
  return (
    <div role="group" aria-label="Reel actions" className="absolute right-2 bottom-4 z-10 flex flex-col items-center gap-3 md:static md:self-end md:pb-4">
      <LikeButton reel={reel} />
      <CommentsButton reel={reel} />
      <SaveButton reel={reel} />
      <ShareButton reel={reel} />
      <ReelMenu reel={reel} />
    </div>
  );
}
