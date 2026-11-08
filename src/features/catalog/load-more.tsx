"use client";

import { useState } from "react";
import { ErrorState } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { api, unwrap } from "@/lib/api";
import { CourseCard } from "./course-card";
import { PAGE_SIZE } from "./page-size";
import type { CatalogQuery } from "./filters";
import type { CoursePageOfSummaries, CourseSummary } from "./types";

/** Pages after the first. The server rendered page one; this asks the API from the browser with the signed cursor it handed back. */
export function LoadMore({ query, cursor: initialCursor }: { query: CatalogQuery; cursor: string }) {
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function more() {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const page = unwrap(await api.GET("/v1/courses", { params: { query: { ...query, limit: PAGE_SIZE, cursor } } })) as CoursePageOfSummaries;
      setCourses((all) => [...all, ...page.items]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {courses.length > 0 && (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <li key={c.id} className="flex">
              <div className="flex-1">
                <CourseCard course={c} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {error !== null && <ErrorState error={error} onRetry={more} />}
      {cursor && error === null && (
        <div className="mt-6 flex justify-center">
          <Button variant="outline" onClick={more} disabled={loading}>
            {loading ? "Loading" : "Load more"}
          </Button>
        </div>
      )}
    </>
  );
}
