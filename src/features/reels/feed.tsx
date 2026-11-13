"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { api, ApiError, unwrap } from "@/lib/api";
import { isReelHidden, isReelUnavailable, markReelUnavailable, useAvailability } from "./availability";
import { flattenReels, useReelFeed, type FeedKind } from "./queries";
import { ReelSlide } from "./slide";
import type { Reel } from "./types";
import { getReelMuted, setReelMuted, useReducedMotion } from "./use-reel-playback";

/** Slides this close to the one on screen keep their video element; the rest are empty frames, so a long swipe never piles up videos. */
const KEEP_AROUND = 2;
/** Ask for the next page when this few reels are left after the one on screen. */
const FETCH_AHEAD = 3;
/** A reel is the one on screen from this share of it being visible (the same threshold the player plays at). */
const ACTIVE_VISIBILITY = 0.6;

const typing = (el: EventTarget | null): boolean => el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
const interactive = (el: EventTarget | null): boolean => el instanceof HTMLElement && (typing(el) || ["BUTTON", "A", "SUMMARY"].includes(el.tagName) || el.getAttribute("role") === "button");

/**
 * The reel the page was built with is the public copy (no likes or saves of this viewer). A signed-in viewer gets their own copy right
 * away; if that says the reel is gone, the feed shows it as unavailable.
 */
function useViewerCopy(first: Reel | undefined, signedIn: boolean): Reel | undefined {
  const id = first?.id;
  const query = useQuery({
    queryKey: ["reels", "one", id],
    enabled: !!id && signedIn,
    initialData: first,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => unwrap(await api.GET("/v1/reels/{id}", { params: { path: { id: id! } } })) as Reel,
  });
  const gone = query.error instanceof ApiError && query.error.status === 404;
  useEffect(() => {
    if (id && gone) markReelUnavailable(id);
  }, [id, gone]);
  return query.data ?? first;
}

/**
 * The vertical reel feed: one reel per screen, snapping. Keyboard: Up/Down (or K/J) move to the previous or next reel, Space pauses or plays
 * the one on screen, M mutes. `first` is a reel to start with (the single reel page); the feed continues after it without repeating it.
 */
export function ReelFeed({ kind, first: publicFirst }: { kind: FeedKind; first?: Reel }) {
  const { status } = useSession();
  const signedOut = kind === "following" && status === "signedOut";
  // Until the session is known the request would go out as a visitor's: the public ranking, with the creators this member blocked in it.
  const waiting = status === "loading";
  const feed = useReelFeed(kind, !signedOut && !waiting);
  const first = useViewerCopy(publicFirst, status === "signedIn");
  const availability = useAvailability();
  const reduced = useReducedMotion();
  const queryClient = useQueryClient();

  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const reels = useMemo(() => {
    const pages = [...(first ? [{ items: [first], nextCursor: null }] : []), ...(feed.data?.pages ?? [])];
    return flattenReels({ pages }).filter((r) => !isReelHidden(availability, r));
  }, [first, feed.data, availability]);
  const unavailable = useMemo(() => reels.map((r) => isReelUnavailable(availability, r)), [reels, availability]);

  const nextAvailable = useCallback(
    (from: number, step: 1 | -1): number | null => {
      for (let i = from + step; i >= 0 && i < reels.length; i += step) if (!unavailable[i]) return i;
      return null;
    },
    [reels.length, unavailable],
  );

  const goTo = useCallback(
    (index: number) => {
      const el = scroller.current?.querySelector<HTMLElement>(`[data-reel-index="${index}"]`);
      el?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      setActive(index);
    },
    [reduced],
  );
  const move = useCallback(
    (step: 1 | -1) => {
      const target = nextAvailable(active, step);
      if (target !== null) goTo(target);
    },
    [active, goTo, nextAvailable],
  );

  // Which reel is on screen.
  useEffect(() => {
    const root = scroller.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= ACTIVE_VISIBILITY) setActive(Number((entry.target as HTMLElement).dataset.reelIndex));
        }
      },
      { root, threshold: [ACTIVE_VISIBILITY] },
    );
    root.querySelectorAll("[data-reel-index]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [reels.length]);

  // More reels before the viewer reaches the end.
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = feed;
  useEffect(() => {
    if (reels.length > 0 && active >= reels.length - FETCH_AHEAD && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [active, reels.length, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  // Keyboard. Typing in a field or having a dialog open leaves the keys alone.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typing(e.target) || document.querySelector('[role="dialog"]')) return;
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        move(1);
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        move(-1);
      } else if (e.key === "m" || e.key === "M") {
        setReelMuted(!getReelMuted());
      } else if (e.key === " " && !interactive(e.target)) {
        e.preventDefault();
        scroller.current?.querySelector<HTMLElement>(`[data-reel-index="${active}"] [data-reel-action="play"]`)?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, move]);

  if (signedOut) {
    return (
      <Empty
        title="Sign in to see who you follow"
        hint="Reels from the creators you follow show up here."
        action={
          <Button asChild>
            <Link href="/sign-in?next=%2Freels%3Ftab%3Dfollowing">Sign in</Link>
          </Button>
        }
      />
    );
  }
  if (waiting || (feed.isPending && reels.length === 0)) return <Loading label="Loading reels" />;
  if (feed.isError && reels.length === 0) return <ErrorState error={feed.error} onRetry={() => void feed.refetch()} />;
  if (reels.length === 0) {
    return kind === "following" ? (
      <Empty
        title="Nothing from the people you follow yet"
        hint="Follow creators and their new reels show up here."
        action={
          <Button asChild variant="outline">
            <Link href="/reels">Watch For you</Link>
          </Button>
        }
      />
    ) : (
      <Empty title="No reels yet" hint="New reels appear here as creators post them." />
    );
  }

  const preloadIndex = nextAvailable(active, 1);

  return (
    <div
      ref={scroller}
      role="feed"
      aria-label={kind === "following" ? "Reels from people you follow" : "Reels for you"}
      aria-busy={isFetchingNextPage}
      className="absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-contain bg-black md:bg-background"
    >
      {reels.map((reel, i) => (
        <ReelSlide
          key={reel.id}
          reel={reel}
          index={i}
          count={hasNextPage ? -1 : reels.length}
          mounted={Math.abs(i - active) <= KEEP_AROUND}
          preload={i === preloadIndex}
          unavailable={unavailable[i]}
          onNext={nextAvailable(i, 1) === null ? undefined : () => goTo(nextAvailable(i, 1)!)}
        />
      ))}
      <div data-reel-end className="grid h-full snap-start place-items-center bg-background p-6 text-center text-foreground">
        {isFetchNextPageError ? (
          <ErrorState error={feed.error} onRetry={() => void fetchNextPage()} />
        ) : hasNextPage ? (
          <Loading label="Loading more reels" />
        ) : (
          <Empty
            title="You are all caught up"
            hint="Come back later for new reels."
            action={
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void queryClient.resetQueries({ queryKey: ["reels", "feed", kind] });
                  goTo(0);
                }}
              >
                Refresh the feed
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}
