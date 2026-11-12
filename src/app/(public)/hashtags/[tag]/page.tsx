import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HashtagReelGrid, type HashtagSort } from "@/features/reels";
import { getHashtag, normaliseTag } from "@/features/reels/server";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ tag: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const SORTS: { sort: HashtagSort; label: string }[] = [
  { sort: "top", label: "Top" },
  { sort: "recent", label: "Recent" },
];
const sortOf = (raw: string | string[] | undefined): HashtagSort => (raw === "recent" ? "recent" : "top");

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const tag = normaliseTag((await params).tag);
  const page = tag ? await getHashtag(tag, sortOf((await searchParams).sort)) : null;
  if (!tag || !page) return { title: "Hashtag not found", robots: { index: false } };
  const title = `#${page.tag} reels`;
  const description = `${page.reelCount} ${page.reelCount === 1 ? "reel" : "reels"} tagged #${page.tag} on Skiller.`;
  const url = `/hashtags/${encodeURIComponent(page.tag)}`;
  const poster = page.items.find((r) => r.media?.poster)?.media?.poster ?? null;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", ...(poster ? { images: [{ url: poster }] } : {}) },
    twitter: { card: poster ? "summary_large_image" : "summary", title, description, ...(poster ? { images: [poster] } : {}) },
  };
}

export default async function HashtagPage({ params, searchParams }: Props) {
  const tag = normaliseTag((await params).tag);
  const sort = sortOf((await searchParams).sort);
  const page = tag ? await getHashtag(tag, sort) : null;
  if (!tag || !page) notFound();
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="font-display text-3xl font-black tracking-tight break-all sm:text-4xl">#{page.tag}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {page.reelCount} {page.reelCount === 1 ? "reel" : "reels"}
      </p>
      <nav aria-label="Sort reels" className="mt-4 flex gap-2">
        {SORTS.map((s) => (
          <Link
            key={s.sort}
            href={s.sort === "top" ? `/hashtags/${encodeURIComponent(page.tag)}` : `/hashtags/${encodeURIComponent(page.tag)}?sort=${s.sort}`}
            aria-current={s.sort === sort ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60",
              s.sort === sort ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
            )}
          >
            {s.label}
          </Link>
        ))}
      </nav>
      <div className="mt-6">
        {/* Keyed by tag and sort, so each ordering keeps its own list. */}
        <HashtagReelGrid key={`${page.tag}:${sort}`} tag={page.tag} sort={sort} initial={{ items: page.items, nextCursor: page.nextCursor }} />
      </div>
    </div>
  );
}
