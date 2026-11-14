import "server-only";
import type { MetadataRoute } from "next";
import { publicFetch } from "@/lib/api/server";
import { env } from "@/lib/env";
import { loadLegalDoc } from "@/lib/legal/docs";
import { LEGAL_SLUGS } from "@/lib/legal/parse";

/**
 * The sitemap is split by kind and by the API's 1,000-item pages (generateSitemaps). Ids look like `courses-0`, `courses-1`, `pages-0`.
 * The API pages by a signed cursor, so page N is reached by walking pages 0..N-1; every one of those reads is cached for an hour.
 */
export const SITEMAP_KINDS = ["courses", "gigs", "profiles", "categories", "hashtags"] as const;
export type SitemapKind = (typeof SITEMAP_KINDS)[number];

/** Cached by the Next data cache; the feed is public data and an hour behind is fine. */
export const SITEMAP_REVALIDATE_SECONDS = 3600;

/** The e2e site sets SITEMAP_CACHE_SECONDS=0 so a course seeded by one test is visible to the next; production never sets it. */
function cacheSeconds(): number {
  const raw = process.env.SITEMAP_CACHE_SECONDS;
  const n = Number(raw);
  return raw !== undefined && raw !== "" && Number.isInteger(n) && n >= 0 ? n : SITEMAP_REVALIDATE_SECONDS;
}

type SitemapPage = { items: { slug: string; updatedAt: string }[]; nextCursor: string | null };

const pathOf: Record<SitemapKind, (slug: string) => string> = {
  courses: (s) => `/courses/${encodeURIComponent(s)}`,
  gigs: (s) => `/gigs/${encodeURIComponent(s)}`,
  profiles: (s) => `/u/${encodeURIComponent(s)}`,
  categories: (s) => `/categories/${encodeURIComponent(s)}`,
  hashtags: (s) => `/hashtags/${encodeURIComponent(s)}`,
};

async function fetchPage(kind: SitemapKind, cursor: string | null): Promise<SitemapPage> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  const page = await publicFetch<SitemapPage>(`/v1/public/sitemap/${kind}${query}`, { revalidate: cacheSeconds() });
  // A thrown error (never an empty list) keeps the last good sitemap in place when the API is down.
  if (!page) throw new Error(`Sitemap feed for ${kind} is missing`);
  return page;
}

/** How many API pages one kind has (an empty kind has none). */
async function pageCount(kind: SitemapKind): Promise<number> {
  let count = 0;
  let cursor: string | null = null;
  do {
    const page: SitemapPage = await fetchPage(kind, cursor);
    if (page.items.length > 0) count += 1;
    cursor = page.nextCursor;
  } while (cursor);
  return count;
}

export async function sitemapIds(): Promise<string[]> {
  const counts = await Promise.all(SITEMAP_KINDS.map(async (kind) => ({ kind, pages: await pageCount(kind) })));
  return ["pages-0", ...counts.flatMap(({ kind, pages }) => Array.from({ length: pages }, (_, n) => `${kind}-${n}`))];
}

export function parseSitemapId(id: string): { kind: SitemapKind | "pages"; page: number } | null {
  const match = /^([a-z]+)-(\d+)$/.exec(id);
  if (!match) return null;
  const kind = match[1];
  if (kind !== "pages" && !(SITEMAP_KINDS as readonly string[]).includes(kind)) return null;
  return { kind: kind as SitemapKind | "pages", page: Number(match[2]) };
}

const abs = (path: string) => `${env.siteUrl}${path}`;

/** The pages that are not in the API feed: landing, the two catalogs and the legal pages that are final (a draft is noindex and stays out). */
async function staticEntries(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [{ url: abs("/") }, { url: abs("/courses") }, { url: abs("/gigs") }];
  for (const slug of LEGAL_SLUGS) {
    const doc = await loadLegalDoc(slug);
    if (doc && doc.status === "final") entries.push({ url: abs(`/legal/${doc.slug}`), lastModified: new Date(`${doc.updated}T00:00:00Z`) });
  }
  return entries;
}

/** The entries of one sitemap id, as canonical absolute addresses. An unknown id gives an empty list. */
export async function sitemapEntries(id: string): Promise<MetadataRoute.Sitemap> {
  const parsed = parseSitemapId(id);
  if (!parsed) return [];
  if (parsed.kind === "pages") return parsed.page === 0 ? staticEntries() : [];
  const { kind, page } = parsed;
  let cursor: string | null = null;
  let current: SitemapPage = { items: [], nextCursor: null };
  for (let n = 0; n <= page; n++) {
    current = await fetchPage(kind, cursor);
    cursor = current.nextCursor;
    if (n < page && !cursor) return [];
  }
  return current.items.map((item) => ({ url: abs(pathOf[kind](item.slug)), lastModified: new Date(item.updatedAt) }));
}

const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** One sitemap: a urlset with a loc and lastmod per entry. */
export function urlsetXml(entries: MetadataRoute.Sitemap): string {
  const body = entries
    .map((e) => {
      const lastmod = e.lastModified ? `<lastmod>${new Date(e.lastModified).toISOString()}</lastmod>` : "";
      return `  <url><loc>${xmlEscape(e.url)}</loc>${lastmod}</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

/** The sitemap index served at /sitemap.xml: one entry per sitemap id. */
export function sitemapIndexXml(ids: string[]): string {
  const body = ids.map((id) => `  <sitemap><loc>${xmlEscape(abs(`/sitemap/${id}.xml`))}</loc></sitemap>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`;
}
