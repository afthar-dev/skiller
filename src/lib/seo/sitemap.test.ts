import { beforeEach, describe, expect, it, vi } from "vitest";

const publicFetch = vi.fn();
vi.mock("@/lib/api/server", () => ({ publicFetch: (...a: unknown[]) => publicFetch(...a) }));
const loadLegalDoc = vi.fn();
vi.mock("@/lib/legal/docs", () => ({ loadLegalDoc: (...a: unknown[]) => loadLegalDoc(...a) }));

import { parseSitemapId, sitemapEntries, sitemapIds, sitemapIndexXml } from "./sitemap";

type Item = { slug: string; updatedAt: string };
const item = (slug: string): Item => ({ slug, updatedAt: "2026-01-02T03:04:05.000Z" });

/** A feed per kind: pages of items chained by cursors "<kind>:1", "<kind>:2", ... */
function feeds(pages: Record<string, Item[][]>) {
  publicFetch.mockImplementation(async (path: string) => {
    const [, kind, cursor] = /^\/v1\/public\/sitemap\/(\w+)(?:\?cursor=(.+))?$/.exec(path)!;
    const list = pages[kind] ?? [];
    const n = cursor ? Number(decodeURIComponent(cursor).split(":")[1]) : 0;
    return { items: list[n] ?? [], nextCursor: n + 1 < list.length ? `${kind}:${n + 1}` : null };
  });
}

beforeEach(() => {
  publicFetch.mockReset();
  loadLegalDoc.mockReset();
  loadLegalDoc.mockResolvedValue({ slug: "terms", status: "draft", updated: "2026-11-14" });
});

describe("sitemap ids", () => {
  it("lists the static pages and one id per kind per API page (empty kinds have none)", async () => {
    feeds({ courses: [[item("a")], [item("b")]], gigs: [[item("g")]], profiles: [[item("p")]], categories: [], hashtags: [[item("t")]] });
    expect(await sitemapIds()).toEqual(["pages-0", "courses-0", "courses-1", "gigs-0", "profiles-0", "hashtags-0"]);
  });

  it("reads the feed with the cached public fetch (which carries the server secret) for an hour", async () => {
    feeds({});
    await sitemapIds();
    for (const call of publicFetch.mock.calls) expect(call[1]).toEqual({ revalidate: 3600 });
  });

  it("fails (and so keeps the last good sitemap) when the feed is down, instead of listing nothing", async () => {
    publicFetch.mockRejectedValue(new Error("API down"));
    await expect(sitemapIds()).rejects.toThrow("API down");
  });

  it("rejects ids it does not know", () => {
    expect(parseSitemapId("courses-0")).toEqual({ kind: "courses", page: 0 });
    expect(parseSitemapId("reels-0")).toBeNull();
    expect(parseSitemapId("courses")).toBeNull();
  });
});

describe("sitemap index", () => {
  it("has one entry per id, as canonical absolute addresses", async () => {
    feeds({ courses: [[item("a")], [item("b")]], gigs: [[item("g")]], profiles: [], categories: [], hashtags: [] });
    const xml = sitemapIndexXml(await sitemapIds());
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual(["http://site.test/sitemap/pages-0.xml", "http://site.test/sitemap/courses-0.xml", "http://site.test/sitemap/courses-1.xml", "http://site.test/sitemap/gigs-0.xml"]);
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  });
});

describe("sitemap entries", () => {
  it("uses canonical absolute urls, the right path per kind and the item's updatedAt", async () => {
    feeds({
      courses: [[item("intro")]],
      gigs: [[item("logo")]],
      profiles: [[item("ada")]],
      categories: [[item("design")]],
      hashtags: [[item("react")]],
    });
    const urls: Record<string, string> = {};
    for (const kind of ["courses", "gigs", "profiles", "categories", "hashtags"]) {
      const [entry] = await sitemapEntries(`${kind}-0`);
      urls[kind] = entry.url;
      expect(entry.lastModified).toEqual(new Date("2026-01-02T03:04:05.000Z"));
    }
    expect(urls).toEqual({
      courses: "http://site.test/courses/intro",
      gigs: "http://site.test/gigs/logo",
      profiles: "http://site.test/u/ada",
      categories: "http://site.test/categories/design",
      hashtags: "http://site.test/hashtags/react",
    });
  });

  it("reaches the second API page by walking the cursor", async () => {
    feeds({ courses: [[item("a")], [item("b"), item("c")]] });
    expect((await sitemapEntries("courses-1")).map((e) => e.url)).toEqual(["http://site.test/courses/b", "http://site.test/courses/c"]);
  });

  it("an id past the last page is empty", async () => {
    feeds({ courses: [[item("a")]] });
    expect(await sitemapEntries("courses-3")).toEqual([]);
    expect(await sitemapEntries("nonsense")).toEqual([]);
  });

  it("encodes a slug so the address stays valid", async () => {
    feeds({ hashtags: [[item("a b")]] });
    expect((await sitemapEntries("hashtags-0"))[0].url).toBe("http://site.test/hashtags/a%20b");
  });

  it("lists landing, the catalogs, and only the legal pages that are final", async () => {
    loadLegalDoc.mockImplementation(async (slug: string) => ({ slug, status: slug === "terms" || slug === "privacy" ? "final" : "draft", updated: "2026-11-14" }));
    const urls = (await sitemapEntries("pages-0")).map((e) => e.url);
    expect(urls).toEqual(["http://site.test/", "http://site.test/courses", "http://site.test/gigs", "http://site.test/legal/terms", "http://site.test/legal/privacy"]);
  });

  it("lists no legal page while all the copy is draft", async () => {
    const urls = (await sitemapEntries("pages-0")).map((e) => e.url);
    expect(urls.some((u) => u.includes("/legal/"))).toBe(false);
  });
});

describe("urlset xml", () => {
  it("escapes addresses and writes lastmod", async () => {
    const { urlsetXml } = await import("./sitemap");
    const xml = urlsetXml([{ url: "http://site.test/a?b=1&c=2", lastModified: new Date("2026-01-02T03:04:05.000Z") }, { url: "http://site.test/" }]);
    expect(xml).toContain("<loc>http://site.test/a?b=1&amp;c=2</loc><lastmod>2026-01-02T03:04:05.000Z</lastmod>");
    expect(xml).toContain("<url><loc>http://site.test/</loc></url>");
  });
});
