import Link from "next/link";
import { Info } from "lucide-react";
import { ProfileAvatar } from "@/features/profile";
import { formatPaise } from "@/lib/money/format";
import { Gallery } from "./gallery";
import { MessageSeller } from "./message-seller";
import { PackageTabs } from "./package-tabs";
import type { PublicGig } from "./types";

/** Cover first, then the gallery; the same picture twice is shown once. */
export const picturesOf = (gig: Pick<PublicGig, "coverUrl" | "galleryUrls">): string[] => [...new Set([gig.coverUrl, ...gig.galleryUrls].filter((u): u is string => Boolean(u)))];

/**
 * The gig page body. Everything on it is public data and the same for every visitor; only the "Message seller" control (a client
 * component) looks at the session. Texts are plain: line breaks kept, nothing parsed as markup.
 */
export function GigDetail({ gig }: { gig: PublicGig }) {
  const { seller } = gig;
  const lowest = gig.packages.reduce<(typeof gig.packages)[number] | undefined>((best, p) => (best === undefined || BigInt(p.pricePaise) < BigInt(best.pricePaise) ? p : best), undefined);
  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:grid lg:grid-cols-[1fr_22rem] lg:gap-10 lg:py-10">
      <div className="min-w-0 space-y-8">
        <header className="space-y-3">
          <h1 className="font-display text-3xl leading-tight font-black tracking-tight text-balance sm:text-4xl">{gig.title}</h1>
          {seller && (
            <p className="flex items-center gap-2 text-sm">
              <ProfileAvatar url={seller.avatarUrl} name={seller.displayName} handle={seller.handle} className="size-8 border-0 text-xs" />
              <span>
                By{" "}
                <Link href={`/u/${seller.handle}`} className="rounded-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
                  {seller.displayName}
                </Link>
              </span>
            </p>
          )}
        </header>

        <Gallery slug={gig.slug} title={gig.title} pictures={picturesOf(gig)} />

        <section aria-labelledby="about-heading">
          <h2 id="about-heading" className="mb-3 font-display text-xl font-bold">
            About this gig
          </h2>
          <p className="break-words whitespace-pre-line">{gig.description}</p>
          {gig.tags.length > 0 && (
            <ul aria-label="Tags" className="mt-4 flex flex-wrap gap-2">
              {gig.tags.map((tag) => (
                <li key={tag} className="rounded-full border border-border px-3 py-1 text-sm">
                  {tag}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="packages-heading">
          <h2 id="packages-heading" className="mb-3 font-display text-xl font-bold">
            Packages
          </h2>
          <PackageTabs packages={gig.packages} />
          <p role="note" className="mt-4 flex gap-2 rounded-lg border border-border bg-muted/50 p-3 text-sm">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{gig.paymentNotice}</span>
          </p>
        </section>

        {gig.faqs.length > 0 && (
          <section aria-labelledby="faq-heading">
            <h2 id="faq-heading" className="mb-3 font-display text-xl font-bold">
              Questions and answers
            </h2>
            <ul className="divide-y divide-border rounded-xl border border-border">
              {gig.faqs.map((f, i) => (
                <li key={`${f.question}-${i}`}>
                  <details className="group p-4">
                    <summary className="min-h-6 cursor-pointer rounded-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60">{f.question}</summary>
                    <p className="mt-2 break-words whitespace-pre-line text-muted-foreground">{f.answer}</p>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <aside className="mt-8 lg:sticky lg:top-20 lg:mt-0 lg:self-start">
        <div className="space-y-3 rounded-xl border border-border p-4">
          {lowest && (
            <p className="text-sm text-muted-foreground">
              Starting at <span className="font-display text-2xl font-extrabold text-foreground tabular-nums">{formatPaise(lowest.pricePaise)}</span>
            </p>
          )}
          {seller && (
            <div>
              <p className="font-semibold">{seller.displayName}</p>
              {seller.headline && <p className="text-sm text-muted-foreground">{seller.headline}</p>}
            </div>
          )}
          <MessageSeller gig={{ id: gig.id, slug: gig.slug, sellerHandle: seller?.handle ?? null }} />
        </div>
      </aside>
    </article>
  );
}
