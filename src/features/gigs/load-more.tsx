"use client";

import { useState } from "react";
import { ErrorState } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { api, unwrap } from "@/lib/api";
import type { GigQuery } from "./filters";
import { GigGrid } from "./gig-list";
import { PAGE_SIZE } from "./page-size";
import type { GigCard, GigPage } from "./types";

/**
 * Pages after the first. The server rendered page one; this asks the API from the browser with the signed cursor it handed back.
 * A gig is shown once however the pages overlap (the list is live: a gig can move between pages while the visitor reads).
 */
export function LoadMore({ query, cursor: initialCursor, shown }: { query: GigQuery; cursor: string; shown: string[] }) {
  const [gigs, setGigs] = useState<GigCard[]>([]);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function more() {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const page = unwrap(await api.GET("/v1/gigs", { params: { query: { ...query, limit: PAGE_SIZE, cursor } } })) as GigPage;
      const seen = new Set([...shown, ...gigs.map((g) => g.id)]);
      setGigs((all) => [...all, ...page.items.filter((g) => !seen.has(g.id))]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {gigs.length > 0 && <GigGrid gigs={gigs} className="mt-4" />}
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
