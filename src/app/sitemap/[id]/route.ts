import { parseSitemapId, sitemapEntries, urlsetXml } from "@/lib/seo/sitemap";

// One sitemap of the index at /sitemap.xml: /sitemap/courses-0.xml, /sitemap/pages-0.xml, ... Rendered on request (the build has no API to
// ask); the feed it reads is cached for an hour. These are route handlers, not src/app/sitemap.ts, because Next gives that file the
// address /sitemap.xml and writes no index for the pieces generateSitemaps makes.
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: file } = await params;
  const id = file.endsWith(".xml") ? file.slice(0, -4) : "";
  if (!parseSitemapId(id)) return new Response("Not found", { status: 404 });
  return new Response(urlsetXml(await sitemapEntries(id)), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=3600" },
  });
}
