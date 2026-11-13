import { paiseToRupees, rupeesToPaise } from "@/lib/money/rupees";

export const SORTS = ["relevance", "newest", "price_asc", "price_desc"] as const;

export type GigQuery = {
  q?: string;
  category?: string;
  /** Paise, as a digit string (the API's own unit): the lowest package price. */
  minPrice?: string;
  maxPrice?: string;
  sort: (typeof SORTS)[number];
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (raw: RawParams, key: string): string | undefined => {
  const v = raw[key];
  return Array.isArray(v) ? v[0] : v;
};

/**
 * Reads the gig catalog's filters from a page's search parameters. Anything the API would reject is dropped here, so a hand-edited url
 * shows the unfiltered list instead of an error. A min above the max is dropped too (the API refuses that pair).
 */
export function parseGigParams(raw: RawParams): GigQuery {
  const sort = SORTS.find((s) => s === first(raw, "sort")) ?? "relevance";
  const query: GigQuery = { sort };
  const q = first(raw, "q")?.trim().slice(0, 100);
  if (q) query.q = q;
  const category = first(raw, "category");
  if (category && /^[a-z0-9-]{1,60}$/.test(category)) query.category = category;
  const min = first(raw, "minPrice");
  const max = first(raw, "maxPrice");
  const minOk = min && /^\d{1,12}$/.test(min) ? min.replace(/^0+(?=\d)/, "") : undefined;
  const maxOk = max && /^\d{1,12}$/.test(max) ? max.replace(/^0+(?=\d)/, "") : undefined;
  if (minOk && maxOk && BigInt(minOk) > BigInt(maxOk)) return query;
  if (minOk) query.minPrice = minOk;
  if (maxOk) query.maxPrice = maxOk;
  return query;
}

/** The url / API query for a gig query. Fixed order, defaults left out, so parse then serialise is stable. */
export function toGigSearch(query: GigQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (query.q) p.set("q", query.q);
  if (query.category) p.set("category", query.category);
  if (query.minPrice) p.set("minPrice", query.minPrice);
  if (query.maxPrice) p.set("maxPrice", query.maxPrice);
  if (query.sort !== "relevance") p.set("sort", query.sort);
  return p;
}

/** How many filters (not the search words or the sort) are narrowing the list. */
export const activeGigFilterCount = (query: GigQuery): number => [query.category, query.minPrice, query.maxPrice].filter(Boolean).length;

/** A price box value ("499") to the paise string the url carries; "" means no limit; null is not an amount. */
export function priceBoxToPaise(text: string): string | undefined | null {
  if (text.trim() === "") return undefined;
  return rupeesToPaise(text);
}

/** The paise string of a filter shown back in a price box. */
export const paiseToPriceBox = (paise: string | undefined): string => (paise ? paiseToRupees(paise) : "");
