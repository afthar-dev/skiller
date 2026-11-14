import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/site";
import Link from "next/link";
import { ReelSearchBox, ReelSearchResults } from "@/features/reels";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = pageMetadata({
  title: "Search reels",
  description: "Search short videos from Skiller creators by caption or hashtag.",
  path: "/search/reels",
  noindex: true,
});

const tabClass = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

export default async function SearchReelsPage({ searchParams }: Props) {
  const raw = (await searchParams).q;
  const q = (typeof raw === "string" ? raw : "").slice(0, 100);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="font-display text-3xl font-black tracking-tight sm:text-4xl">Search</h1>
      <nav aria-label="What to search" className="mt-4 flex gap-2">
        <Link href={q ? `/courses?q=${encodeURIComponent(q)}` : "/courses"} className={`${tabClass} border-border hover:bg-muted`}>
          Courses
        </Link>
        <Link href={q ? `/search/reels?q=${encodeURIComponent(q)}` : "/search/reels"} aria-current="page" className={`${tabClass} border-foreground bg-foreground text-background`}>
          Reels
        </Link>
        <Link href={q ? `/gigs?q=${encodeURIComponent(q)}` : "/gigs"} className={`${tabClass} border-border hover:bg-muted`}>
          Gigs
        </Link>
      </nav>
      <div className="mt-4">
        <ReelSearchBox key={q} q={q} />
      </div>
      <div className="mt-6" aria-live="polite">
        <ReelSearchResults key={q} q={q} />
      </div>
    </div>
  );
}
