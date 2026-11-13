import Link from "next/link";
import { Empty, ErrorState } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { visitorIp } from "@/lib/api/server";
import { CourseCard } from "./course-card";
import { FilterBar } from "./filter-bar";
import { activeFilterCount, toCatalogSearch, type CatalogQuery } from "./filters";
import { LoadMore } from "./load-more";
import { getCategories, searchCourses } from "./queries";
import type { CoursePageOfSummaries } from "./types";

/**
 * The catalog: search box, filters, first page of results (server render) and "Load more". Shared by /courses and the category pages,
 * where `category` is fixed by the page and not shown as a filter.
 */
export async function CatalogView({ query, basePath, categoryName }: { query: CatalogQuery; basePath: string; categoryName?: string }) {
  const fixedCategory = categoryName !== undefined;
  const [categories, result] = await Promise.all([
    getCategories().catch(() => []),
    visitorIp().then((ip) =>
      searchCourses(query, ip).then(
        (page) => ({ page, error: null as unknown }),
        (error: unknown) => ({ page: null as CoursePageOfSummaries | null, error }),
      ),
    ),
  ]);

  const filtered = Boolean(query.q) || activeFilterCount(query, fixedCategory) > 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="font-display text-3xl font-black tracking-tight sm:text-4xl">{categoryName ?? "Courses"}</h1>
      {!fixedCategory && (
        <nav aria-label="What to search" className="mt-4 flex gap-2">
          <Link
            href="/courses"
            aria-current="page"
            className="inline-flex min-h-11 items-center rounded-full border border-foreground bg-foreground px-4 text-sm font-medium text-background outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            Courses
          </Link>
          <Link
            href={query.q ? `/search/reels?q=${encodeURIComponent(query.q)}` : "/search/reels"}
            className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            Reels
          </Link>
          <Link
            href={query.q ? `/gigs?q=${encodeURIComponent(query.q)}` : "/gigs"}
            className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            Gigs
          </Link>
        </nav>
      )}
      {!fixedCategory && categories.length > 0 && (
        <nav aria-label="Course categories" className="-mx-4 mt-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ul className="flex gap-2 sm:flex-wrap">
            {categories.map((c) => (
              <li key={c.id} className="shrink-0">
                <Link
                  href={`/categories/${c.slug}`}
                  className="inline-flex min-h-9 items-center rounded-full border border-border px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60"
                >
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div className="mt-5">
        <FilterBar query={query} basePath={basePath} fixedCategory={fixedCategory} />
      </div>

      <div className="mt-6" aria-live="polite">
        {result.error !== null ? (
          <ErrorState error={result.error} />
        ) : !result.page || result.page.items.length === 0 ? (
          <div className="rounded-xl border border-border">
            <Empty
              title={filtered ? "No courses match" : "No courses yet"}
              hint={filtered ? "Try different words or remove a filter." : "Courses appear here as soon as creators publish them."}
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
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.page.items.map((course) => (
                <li key={course.id} className="flex">
                  <div className="flex-1">
                    <CourseCard course={course} />
                  </div>
                </li>
              ))}
            </ul>
            {result.page.nextCursor && (
              // Keyed by the filters, so a new search starts from a fresh "Load more".
              <LoadMore key={toCatalogSearch(query).toString()} query={query} cursor={result.page.nextCursor} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
