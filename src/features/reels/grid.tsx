"use client";

import { Eye, Film } from "lucide-react";
import Link from "next/link";
import { useSession } from "@/features/auth";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { isReelHidden, isReelUnavailable, useAvailability } from "./availability";
import { flattenReels, useHashtagReels, useProfileReels, useReelSearch, useSavedReels, type HashtagSort } from "./queries";
import type { Reel, ReelPage } from "./types";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function ReelTile({ reel }: { reel: Reel }) {
  const poster = reel.media?.poster ?? null;
  const label = reel.caption.trim().split("\n")[0] || `Reel by ${reel.creator.displayName ?? "a creator"}`;
  return (
    <li className="relative">
      <Link
        href={`/reels/${reel.id}`}
        className="group block aspect-[9/16] overflow-hidden rounded-lg bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
        aria-label={`Watch reel: ${label}`}
      >
        {poster ? (
          // A plain img: the API serves the poster from the media host.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" loading="lazy" decoding="async" className="size-full object-cover transition-transform group-hover:scale-[1.02]" />
        ) : (
          <span aria-hidden className="grid size-full place-items-center text-muted-foreground">
            <Film className="size-8" />
          </span>
        )}
        <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/75 to-transparent px-2 pt-8 pb-2 text-xs font-medium text-white">
          <Eye aria-hidden className="size-3.5" /> {compact.format(reel.counts.views)}
          <span className="sr-only"> views</span>
        </span>
      </Link>
    </li>
  );
}

type ListResult = {
  data: { pages: ReelPage[] } | undefined;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
};

/** A paged grid of reel tiles with its own loading, error and empty states and a Load more button. */
export function ReelGrid({ list, empty }: { list: ListResult; empty: { title: string; hint?: string } }) {
  const availability = useAvailability();
  if (list.isPending) return <Loading label="Loading reels" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const reels = flattenReels(list.data).filter((r) => !isReelHidden(availability, r) && !isReelUnavailable(availability, r));
  if (reels.length === 0 && !list.hasNextPage) return <Empty title={empty.title} hint={empty.hint} />;
  return (
    <div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {reels.map((r) => (
          <ReelTile key={r.id} reel={r} />
        ))}
      </ul>
      {list.hasNextPage && (
        <div className="mt-6 flex justify-center">
          <Button type="button" variant="outline" className="h-11" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            {list.isFetchingNextPage ? "Loading" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}

/** The Reels tab of a profile. */
export function ProfileReels({ handle }: { handle: string }) {
  return <ReelGrid list={useProfileReels(handle)} empty={{ title: "No reels yet", hint: "Reels this creator posts show up here." }} />;
}

/** Reels the member saved, newest save first. Reels that are no longer public are left out by the API. */
export function SavedReels() {
  return <ReelGrid list={useSavedReels()} empty={{ title: "No saved reels", hint: "Tap the bookmark on a reel to keep it here." }} />;
}

export function ReelSearchResults({ q }: { q: string }) {
  const list = useReelSearch(q);
  if (!q.trim()) return <Empty title="Search reels" hint="Type words from a caption, or a hashtag." />;
  return <ReelGrid list={list} empty={{ title: "No reels match", hint: "Try different words or a hashtag." }} />;
}

/**
 * A hashtag page starts from the server-rendered public copy. Until the session is known that copy might be shown to a member who blocked
 * some of its creators, so it stays in the page (crawlers and the first byte need it) but out of sight, reach and the reading order.
 */
export function HashtagReelGrid({ tag, sort, initial }: { tag: string; sort: HashtagSort; initial: ReelPage }) {
  const loading = useSession().status === "loading";
  const grid = <ReelGrid list={useHashtagReels(tag, sort, initial)} empty={{ title: "No reels yet", hint: "Reels with this hashtag appear here." }} />;
  if (!loading) return grid;
  return (
    <div className="relative">
      <div aria-busy="true" aria-hidden="true" className="invisible">
        {grid}
      </div>
      <div className="absolute inset-0">
        <Loading label="Loading reels" />
      </div>
    </div>
  );
}
