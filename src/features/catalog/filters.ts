export const SORTS = ["relevance", "newest", "rating", "popular"] as const;
export const LEVELS = ["BEGINNER", "INTERMEDIATE", "ADVANCED", "ALL"] as const;
export const LANGUAGES = ["en", "hi", "ta", "te", "bn", "mr", "gu", "kn", "ml", "pa", "ur", "or", "as", "fr", "de", "es", "ar", "zh", "ja"] as const;
export const PRICES = ["free", "paid"] as const;

export type CatalogQuery = {
  q?: string;
  category?: string;
  level?: (typeof LEVELS)[number];
  language?: (typeof LANGUAGES)[number];
  price?: (typeof PRICES)[number];
  /** Paise, as a digit string (the API's own unit). */
  minPrice?: string;
  maxPrice?: string;
  minRating?: number;
  sort: (typeof SORTS)[number];
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (raw: RawParams, key: string): string | undefined => {
  const v = raw[key];
  return Array.isArray(v) ? v[0] : v;
};
const oneOf = <T extends string>(allowed: readonly T[], v: string | undefined): T | undefined => allowed.find((a) => a === v);

/**
 * Reads the catalog's filters from a page's search parameters. Anything the API would reject is dropped here, so a hand-edited url
 * shows the unfiltered list instead of an error. `fixed` pins values (a category page's category).
 */
export function parseCatalogParams(raw: RawParams, fixed: Partial<Pick<CatalogQuery, "category">> = {}): CatalogQuery {
  const query: CatalogQuery = { sort: oneOf(SORTS, first(raw, "sort")) ?? "relevance" };
  const q = first(raw, "q")?.trim().slice(0, 100);
  if (q) query.q = q;
  const category = fixed.category ?? first(raw, "category");
  if (category && /^[a-z0-9-]{1,60}$/.test(category)) query.category = category;
  const level = oneOf(LEVELS, first(raw, "level"));
  if (level) query.level = level;
  const language = oneOf(LANGUAGES, first(raw, "language"));
  if (language) query.language = language;
  const price = oneOf(PRICES, first(raw, "price"));
  if (price) query.price = price;
  const minPrice = first(raw, "minPrice");
  if (minPrice && /^\d{1,12}$/.test(minPrice)) query.minPrice = minPrice;
  const maxPrice = first(raw, "maxPrice");
  if (maxPrice && /^\d{1,12}$/.test(maxPrice)) query.maxPrice = maxPrice;
  const minRating = first(raw, "minRating");
  if (minRating && /^[1-5]$/.test(minRating)) query.minRating = Number(minRating);
  return query;
}

/** The url / API query for a catalog query. Fixed order, defaults left out, so parse then serialise is stable. */
export function toCatalogSearch(query: CatalogQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (query.q) p.set("q", query.q);
  if (query.category) p.set("category", query.category);
  if (query.level) p.set("level", query.level);
  if (query.language) p.set("language", query.language);
  if (query.price) p.set("price", query.price);
  if (query.minPrice) p.set("minPrice", query.minPrice);
  if (query.maxPrice) p.set("maxPrice", query.maxPrice);
  if (query.minRating) p.set("minRating", String(query.minRating));
  if (query.sort !== "relevance") p.set("sort", query.sort);
  return p;
}

/** How many filters (not the search words or the sort) are narrowing the list. */
export function activeFilterCount(query: CatalogQuery, ignoreCategory = false): number {
  return [query.category && !ignoreCategory, query.level, query.language, query.price, query.minPrice, query.maxPrice, query.minRating].filter(Boolean).length;
}
