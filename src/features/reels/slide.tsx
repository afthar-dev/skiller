"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/features/profile";
import { Caption } from "./caption";
import { LinkCard } from "./link-card";
import { Player } from "./player";
import { SlideExtras } from "./slide-extras";
import type { Reel, ReelCreator } from "./types";

/** The avatar rendition to use: the 128 px one when the API gave sizes, else any. */
export function avatarOf(creator: ReelCreator): string | null {
  const sizes = creator.avatar;
  if (!sizes) return null;
  return sizes["128"] ?? sizes["256"] ?? sizes["64"] ?? Object.values(sizes)[0] ?? null;
}

type Props = {
  reel: Reel;
  index: number;
  /** How many reels the feed has, or -1 while more pages can still load. */
  count: number;
  /** False for a slide far from the one on screen: it keeps its place in the list but holds no video. */
  mounted: boolean;
  /** The reel after the one on screen: its stream is loaded ahead of time. */
  preload: boolean;
  /** Hidden, removed or deleted while the feed was open. */
  unavailable: boolean;
  /** Moves on to the next reel that can be watched; absent on the last one. */
  onNext?: () => void;
};

function CreatorLine({ reel }: { reel: Reel }) {
  const { creator } = reel;
  const name = creator.displayName ?? creator.handle ?? "Creator";
  const body = (
    <>
      <ProfileAvatar url={avatarOf(creator)} name={name} handle={creator.handle ?? creator.id} className="size-9 text-xs" />
      <span className="truncate text-sm font-semibold">{creator.handle ? `@${creator.handle}` : name}</span>
    </>
  );
  return creator.handle ? (
    <Link href={`/u/${creator.handle}`} className="flex min-h-11 w-fit max-w-full items-center gap-2 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-white/70">
      {body}
    </Link>
  ) : (
    <div className="flex min-h-11 items-center gap-2">{body}</div>
  );
}

function CaptionBlock({ reel }: { reel: Reel }) {
  const [open, setOpen] = useState(false);
  const long = reel.caption.length > 120 || reel.caption.split("\n").length > 2;
  if (!reel.caption.trim()) return null;
  return (
    <div className="text-sm">
      <Caption text={reel.caption} className={open ? "max-h-[40dvh] overflow-y-auto" : "line-clamp-2"} />
      {long && (
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-1 min-h-8 rounded-sm text-xs font-semibold underline underline-offset-2 outline-none focus-visible:ring-[3px] focus-visible:ring-white/70">
          {open ? "Show less" : "More"}
        </button>
      )}
    </div>
  );
}

/** One screen of the feed: the video with the creator and caption over it, and the actions beside it (over it on a phone). */
export function ReelSlide({ reel, index, count, mounted, preload, unavailable, onNext }: Props) {
  return (
    <article
      data-reel-index={index}
      data-reel-id={reel.id}
      aria-roledescription="reel"
      aria-posinset={index + 1}
      aria-setsize={count}
      aria-label={count > 0 ? `Reel ${index + 1} of ${count}` : `Reel ${index + 1}`}
      className="relative flex h-full snap-start snap-always items-center justify-center md:gap-4"
    >
      {unavailable ? (
        <div className="grid h-full w-full place-items-center bg-background text-foreground">
          <Empty
            title="This reel is no longer available"
            hint="The creator removed it, or it was taken down."
            action={
              onNext ? (
                <Button type="button" onClick={onNext}>
                  Next reel
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : mounted ? (
        <>
          <div className="relative h-full max-w-full aspect-[9/16] bg-black">
            <Player reel={reel} preload={preload} className="size-full" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-3 pt-16 pr-16 pb-4 text-white md:pr-3">
              <div className="pointer-events-auto flex flex-col gap-1">
                <CreatorLine reel={reel} />
                <CaptionBlock reel={reel} />
                <LinkCard reel={reel} />
              </div>
            </div>
          </div>
          <SlideExtras reel={reel} />
        </>
      ) : null}
    </article>
  );
}
