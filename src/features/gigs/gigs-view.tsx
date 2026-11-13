import Link from "next/link";
import { Empty, ErrorState } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { getCategories } from "@/features/catalog/server";
import { visitorIp } from "@/lib/api/server";
import { FilterBar } from "./filter-bar";
import { activeGigFilterCount, toGigSearch, type GigQuery } from "./filters";
import { GigGrid } from "./gig-list";
import { LoadMore } from "./load-more";
import { searchGigs } from "./queries";
import type { GigPage } from "./types";

const tab = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

/** The gig catalog: search box, filters, first page of results (server render) and "Load more". Reads no session: it is the same for every visitor. */
export async function GigsView({ query, basePath }: { query: GigQuery; basePath: string }) {
  const [categories, result] = await Promise.all([
    getCategories().catch(() => []),
    visitorIp().then((ip) =>
      searchGigs(query, ip).then(
        (page) => ({ page, error: null as unknown }),
        (error: unknown) => ({ page: null as GigPage | null, error }),
      ),
    ),
  ]);
  const filtered = Boolean(query.q) || activeGigFilterCount(query) > 0;
  const q = query.q ? `?q=${encodeURIComponent(query.q)}` : "";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="font-display text-3xl font-black tracking-tight sm:text-4xl">Gigs</h1>
      <nav aria-label="What to search" className="mt-4 flex gap-2">
        <Link href={`/courses${q}`} className={`${tab} border-border hover:bg-muted`}>
          Courses
        </Link>
        <Link href={`/search/reels${q}`} className={`${tab} border-border hover:bg-muted`}>
          Reels
        </Link>
        <Link href={basePath} aria-current="page" className={`${tab} border-foreground bg-foreground text-background`}>
          Gigs
        </Link>
      </nav>
      <div className="mt-5">
        <FilterBar query={query} basePath={basePath} categories={categories.map((c) => ({ slug: c.slug, name: c.name }))} />
      </div>

      <div className="mt-6" aria-live="polite">
        {result.error !== null ? (
          <ErrorState error={result.error} />
        ) : !result.page || result.page.items.length === 0 ? (
          <div className="rounded-xl border border-border">
            <Empty
              title={filtered ? "No gigs match" : "No gigs yet"}
              hint={filtered ? "Try different words or remove a filter." : "Gigs appear here as soon as creators put them live."}
              action={
                filtered ? (
                  <Button asChild variant="outline">
                    <Link href={basePath}>Clear filters</Link>
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <GigGrid gigs={result.page.items} />
            {result.page.nextCursor && (
              // Keyed by the filters, so a new search starts from a fresh "Load more".
              <LoadMore key={toGigSearch(query).toString()} query={query} cursor={result.page.nextCursor} shown={result.page.items.map((g) => g.id)} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
