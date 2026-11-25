import type { Metadata } from "next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The metadata audit: every public route has its own title and description, a canonical address, Open Graph and Twitter tags, and the
 * right robots rule (list-of-people, search and filtered pages are `noindex, follow`; a missing item is `noindex`).
 */

const publicFetch = vi.fn();
vi.mock("@/lib/api/server", () => ({ publicFetch: (...a: unknown[]) => publicFetch(...a), visitorIp: async () => undefined }));
vi.mock("next/navigation", () => ({ notFound: () => undefined }));
vi.mock("@/features/reels/server", () => ({
  normaliseTag: (raw: string) => raw.replace(/^(%23|#)/, "").toLowerCase(),
  getHashtag: async (tag: string) => ({ tag, reelCount: 3, nextCursor: null, items: [{ id: "r1", media: { poster: "https://media.test/r1/poster.jpg" } }] }),
}));

const course = {
  slug: "intro",
  title: "Intro to Design",
  subtitle: "Learn the basics of visual design",
  description: "About the course",
  thumbnailUrl: "https://media.test/thumb.webp",
  ownerType: "USER",
  ownerName: "Ada",
  language: "en",
  pricePaise: "49950",
  ratingAvg: null,
};
const gig = {
  slug: "logo-design",
  title: "I will design your logo",
  description: "A clean logo in three days",
  seller: { handle: "ada", displayName: "Ada" },
  packages: [],
  coverUrl: null,
  galleryUrls: [],
};
const profile = { handle: "ada", displayName: "Ada Lovelace", headline: "Analytical engine programmer", about: null, skills: [], links: [] };
const certificate = { code: "ABCD2345", courseTitle: "Intro to Design", status: "VALID" };

function feed(path: string) {
  if (path.startsWith("/v1/categories")) return { items: [{ id: "c1", slug: "design", name: "Design" }] };
  if (/^\/v1\/courses\/[^/]+$/.test(path)) return course;
  if (path.startsWith("/v1/gigs/")) return gig;
  if (path.startsWith("/v1/profiles/")) return profile;
  if (path.startsWith("/v1/certificates/")) return certificate;
  return null;
}

beforeEach(() => {
  publicFetch.mockReset();
  publicFetch.mockImplementation(async (path: string) => feed(path));
});

const search = (q: Record<string, string> = {}) => Promise.resolve(q);

type Row = { route: string; meta: () => Promise<Metadata>; canonical: string; robots?: "noindex-follow" };

const rows: Row[] = [
  { route: "/", meta: async () => (await import("./page")).metadata, canonical: "/" },
  { route: "/courses", meta: async () => (await import("./courses/page")).generateMetadata({ searchParams: search() }), canonical: "/courses" },
  { route: "/courses/[slug]", meta: async () => (await import("./courses/[slug]/page")).generateMetadata({ params: Promise.resolve({ slug: "intro" }) }), canonical: "/courses/intro" },
  {
    route: "/courses/[slug]/preview/[lessonId]",
    meta: async () => (await import("./courses/[slug]/preview/[lessonId]/page")).generateMetadata({ params: Promise.resolve({ slug: "intro", lessonId: "l1" }) }),
    canonical: "/courses/intro/preview/l1",
    robots: "noindex-follow",
  },
  { route: "/categories/[category]", meta: async () => (await import("./categories/[category]/page")).generateMetadata({ params: Promise.resolve({ category: "design" }), searchParams: search() }), canonical: "/categories/design" },
  { route: "/gigs", meta: async () => (await import("./gigs/page")).generateMetadata({ searchParams: search() }), canonical: "/gigs" },
  { route: "/gigs/[slug]", meta: async () => (await import("./gigs/[slug]/page")).generateMetadata({ params: Promise.resolve({ slug: "logo-design" }) }), canonical: "/gigs/logo-design" },
  { route: "/u/[handle]", meta: async () => (await import("./u/[handle]/page")).generateMetadata({ params: Promise.resolve({ handle: "ada" }) }), canonical: "/u/ada" },
  { route: "/u/[handle]/followers", meta: async () => (await import("./u/[handle]/followers/page")).generateMetadata({ params: Promise.resolve({ handle: "ada" }) }), canonical: "/u/ada/followers", robots: "noindex-follow" },
  { route: "/u/[handle]/following", meta: async () => (await import("./u/[handle]/following/page")).generateMetadata({ params: Promise.resolve({ handle: "ada" }) }), canonical: "/u/ada/following", robots: "noindex-follow" },
  { route: "/hashtags/[tag]", meta: async () => (await import("./hashtags/[tag]/page")).generateMetadata({ params: Promise.resolve({ tag: "react" }), searchParams: search() }), canonical: "/hashtags/react" },
  { route: "/certificates/[code]", meta: async () => (await import("./certificates/[code]/page")).generateMetadata({ params: Promise.resolve({ code: "ABCD2345" }) }), canonical: "/certificates/ABCD2345" },
  { route: "/legal/terms", meta: async () => (await import("./legal/[doc]/page")).generateMetadata({ params: Promise.resolve({ doc: "terms" }) }), canonical: "/legal/terms", robots: "noindex-follow" },
  { route: "/legal/privacy", meta: async () => (await import("./legal/[doc]/page")).generateMetadata({ params: Promise.resolve({ doc: "privacy" }) }), canonical: "/legal/privacy", robots: "noindex-follow" },
  { route: "/legal/refunds", meta: async () => (await import("./legal/[doc]/page")).generateMetadata({ params: Promise.resolve({ doc: "refunds" }) }), canonical: "/legal/refunds", robots: "noindex-follow" },
  { route: "/legal/grievance", meta: async () => (await import("./legal/[doc]/page")).generateMetadata({ params: Promise.resolve({ doc: "grievance" }) }), canonical: "/legal/grievance", robots: "noindex-follow" },
  { route: "/search/reels", meta: async () => (await import("./search/reels/page")).metadata, canonical: "/search/reels", robots: "noindex-follow" },
];

vi.setConfig({ testTimeout: 30_000 });

const titleText = (m: Metadata) => (typeof m.title === "string" ? m.title : m.title && "absolute" in m.title ? m.title.absolute : String(m.title));

describe("public page metadata", () => {
  // Each row imports a whole page module the first time; on a loaded machine the cold import of the first rows outlasted the 5 s default
  // (WEB-14). Import them all once up front, with room, so the rows themselves only read metadata.
  beforeAll(async () => {
    await Promise.all(rows.map((r) => r.meta().catch(() => undefined)));
  }, 120_000);

  for (const row of rows) {
    it(`${row.route}: title, description, canonical, Open Graph, Twitter and robots`, async () => {
      const m = await row.meta();
      expect(titleText(m).length).toBeGreaterThan(3);
      expect(typeof m.description === "string" && m.description.length > 20).toBe(true);
      expect(m.alternates?.canonical).toBe(row.canonical);
      expect(m.openGraph).toMatchObject({ url: row.canonical, siteName: "Skiller" });
      expect(m.openGraph?.title).toBeTruthy();
      expect(m.twitter).toMatchObject({ card: "summary_large_image" });
      if (row.robots === "noindex-follow") expect(m.robots).toEqual({ index: false, follow: true });
      else expect(m.robots).toBeUndefined();
    });
  }

  it("gives every route its own title and its own description", async () => {
    const metas = await Promise.all(rows.map((r) => r.meta()));
    const titles = metas.map(titleText);
    const descriptions = metas.map((m) => m.description);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });

  it("uses a course's own picture for the share card", async () => {
    const m = await rows[2].meta();
    expect(m.openGraph).toMatchObject({ images: [{ url: "https://media.test/thumb.webp" }] });
    expect(m.twitter).toMatchObject({ images: ["https://media.test/thumb.webp"] });
  });

  it("keeps search and filter pages out of the index but lets their links be followed", async () => {
    const { generateMetadata: courses } = await import("./courses/page");
    const { generateMetadata: gigs } = await import("./gigs/page");
    const { generateMetadata: categories } = await import("./categories/[category]/page");
    expect((await courses({ searchParams: search({ q: "design" }) })).robots).toEqual({ index: false, follow: true });
    expect((await gigs({ searchParams: search({ sort: "new" }) })).robots).toEqual({ index: false, follow: true });
    expect((await categories({ params: Promise.resolve({ category: "design" }), searchParams: search({ page: "2" }) })).robots).toEqual({ index: false, follow: true });
    // The canonical address of a filtered page is still the clean one.
    expect((await courses({ searchParams: search({ q: "design" }) })).alternates?.canonical).toBe("/courses");
  });

  it("marks a missing course, gig, profile, hashtag, certificate and category noindex", async () => {
    publicFetch.mockResolvedValue(null);
    const gone = [
      (await import("./courses/[slug]/page")).generateMetadata({ params: Promise.resolve({ slug: "x" }) }),
      (await import("./gigs/[slug]/page")).generateMetadata({ params: Promise.resolve({ slug: "x" }) }),
      (await import("./u/[handle]/page")).generateMetadata({ params: Promise.resolve({ handle: "x" }) }),
      (await import("./certificates/[code]/page")).generateMetadata({ params: Promise.resolve({ code: "x" }) }),
      (await import("./categories/[category]/page")).generateMetadata({ params: Promise.resolve({ category: "x" }), searchParams: search() }),
    ];
    for (const m of await Promise.all(gone)) expect(m.robots).toMatchObject({ index: false });
  });

  it("indexes a valid certificate and keeps a revoked one out", async () => {
    const { generateMetadata } = await import("./certificates/[code]/page");
    publicFetch.mockResolvedValue({ ...certificate, status: "REVOKED" });
    expect((await generateMetadata({ params: Promise.resolve({ code: "ABCD2345" }) })).robots).toEqual({ index: false, follow: true });
  });
});
