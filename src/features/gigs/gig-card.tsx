import Link from "next/link";
import { BriefcaseBusiness } from "lucide-react";
import { ProfileAvatar } from "@/features/profile";
import { formatPaise } from "@/lib/money/format";
import type { GigCard as GigCardData } from "./types";

/** A steady tint per gig, so a list of cards without pictures is still easy to tell apart. */
function hueOf(slug: string): number {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function GigThumb({ slug, title, coverUrl, className = "" }: { slug: string; title: string; coverUrl: string | null; className?: string }) {
  if (coverUrl) {
    return (
      // A plain img: the API already serves a sized webp rendition from the media host, so next/image's optimiser adds nothing.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={coverUrl} alt={`Cover for ${title}`} width={1024} height={768} loading="lazy" decoding="async" className={`bg-muted object-cover ${className}`} />
    );
  }
  const hue = hueOf(slug);
  return (
    <div
      aria-hidden
      className={`grid place-items-center bg-muted ${className}`}
      style={{ backgroundImage: `linear-gradient(135deg, hsl(${hue} 70% 88%), hsl(${(hue + 40) % 360} 70% 78%))` }}
    >
      <BriefcaseBusiness className="size-8 text-neutral-900/70" />
    </div>
  );
}

/** One gig in a list. The price is the API's own string for the lowest package. */
export function GigCard({ gig }: { gig: GigCardData }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-shadow focus-within:ring-[3px] focus-within:ring-ring/60 hover:shadow-md">
      <GigThumb slug={gig.slug} title={gig.title} coverUrl={gig.coverUrl} className="aspect-[4/3] w-full" />
      <div className="flex flex-1 flex-col gap-2 p-4">
        {gig.seller && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <ProfileAvatar url={gig.seller.avatarUrl} name={gig.seller.displayName} handle={gig.seller.handle} className="size-6 border-0 text-[10px]" />
            <span className="truncate">{gig.seller.displayName}</span>
          </p>
        )}
        <h3 className="font-display text-base leading-snug font-bold text-balance">
          <Link href={`/gigs/${gig.slug}`} className="outline-none after:absolute after:inset-0">
            {gig.title}
          </Link>
        </h3>
        <p className="mt-auto pt-2 text-sm text-muted-foreground">
          {gig.startingPricePaise ? (
            <>
              From <span className="font-display text-lg font-extrabold text-foreground tabular-nums">{formatPaise(gig.startingPricePaise)}</span>
            </>
          ) : (
            "Price on request"
          )}
        </p>
      </div>
    </article>
  );
}
