import { cache } from "react";
import { publicFetch } from "@/lib/api/server";
import { gigTag } from "./gig-tag";
import { toGigSearch, type GigQuery } from "./filters";
import { PAGE_SIZE } from "./page-size";
import type { GigPage, PublicGig } from "./types";

/** Server-side reads for the public gig pages. Server components only (publicFetch is server-only). Never reads the session. */

const slugPath = (slug: string) => encodeURIComponent(slug);

/** Gig detail: cached 60 s, tagged, null when it is not live, hidden, removed or unknown. */
export const getGig = cache((slug: string) => publicFetch<PublicGig>(`/v1/gigs/${slugPath(slug)}`, { tags: [gigTag(slug)] }));

/** One page of search results. Dynamic (every query differs) and made for the visitor, so the API counts their address. */
export function searchGigs(query: GigQuery, clientIp: string | undefined): Promise<GigPage | null> {
  const params = toGigSearch(query);
  params.set("limit", String(PAGE_SIZE));
  return publicFetch<GigPage>(`/v1/gigs?${params.toString()}`, { revalidate: 0, clientIp });
}
