/** An hour: how long the sitemap feed may be reused. */
export const SITEMAP_REVALIDATE_SECONDS = 3600;

/** On the production deployment a lower value is refused (build) or ignored (runtime): 0 would make every sitemap request walk the whole API uncached. */
export const SITEMAP_MIN_PRODUCTION_SECONDS = 300;

/** Parses SITEMAP_CACHE_SECONDS. Undefined when unset or not a whole number of seconds >= 0. */
export function parseSitemapCacheSeconds(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

/** The seconds the sitemap feed is cached: the variable when it is valid (and, in production, at least the floor), otherwise an hour. */
export function sitemapCacheSeconds(raw: string | undefined, production: boolean): number {
  const n = parseSitemapCacheSeconds(raw);
  if (n === undefined) return SITEMAP_REVALIDATE_SECONDS;
  if (production && n < SITEMAP_MIN_PRODUCTION_SECONDS) return SITEMAP_REVALIDATE_SECONDS;
  return n;
}
