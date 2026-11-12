"use client";

import { ArrowUpRight, BriefcaseBusiness } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";
import type { Reel } from "./types";

const firstUrl = (sizes: Record<string, string> | null | undefined): string | null => (sizes ? (sizes["256"] ?? sizes["128"] ?? Object.values(sizes)[0] ?? null) : null);

const card =
  "pointer-events-auto flex min-h-14 w-full items-center gap-3 rounded-xl bg-white/95 p-2 pr-3 text-left text-black outline-none focus-visible:ring-[3px] focus-visible:ring-white/80";

/** Tells the API the viewer tapped the course link. Once per tap; the page change does not wait for it and a lost beacon is harmless. */
export function sendLinkClick(reelId: string): void {
  api.POST("/v1/reels/{id}/link-click", { params: { path: { id: reelId } }, body: {}, keepalive: true }).catch(() => {
    // Not worth bothering the viewer with.
  });
}

/** The "View course" card under a reel that links to one of its creator's courses (or a gig). */
export function LinkCard({ reel }: { reel: Reel }) {
  if (reel.course) {
    const { course } = reel;
    const thumb = firstUrl(course.thumbnail);
    return (
      <Link href={`/courses/${course.slug}`} onClick={() => sendLinkClick(reel.id)} className={card}>
        {thumb ? (
          // A plain img: the API serves the picture from the media host.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" width={56} height={56} className="size-11 shrink-0 rounded-lg object-cover" />
        ) : (
          <span aria-hidden className="size-11 shrink-0 rounded-lg bg-neutral-200" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{course.title}</span>
          <span className="block text-xs text-neutral-700">{formatPaise(course.pricePaise, { free: true })}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold">
          View course <ArrowUpRight aria-hidden className="size-4" />
        </span>
      </Link>
    );
  }
  if (reel.gig) {
    const { gig } = reel;
    const thumb = firstUrl(gig.cover);
    return (
      // Gig pages arrive with a later phase; until then the card leads to the "arrives soon" page.
      <Link href="/soon?feature=gigs" className={card}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" width={56} height={56} className="size-11 shrink-0 rounded-lg object-cover" />
        ) : (
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-lg bg-neutral-200">
            <BriefcaseBusiness className="size-5" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{gig.title}</span>
          <span className="block text-xs text-neutral-700">{gig.startingPricePaise ? `From ${formatPaise(gig.startingPricePaise)}` : "Gig"}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold">
          View gig <ArrowUpRight aria-hidden className="size-4" />
        </span>
      </Link>
    );
  }
  return null;
}
