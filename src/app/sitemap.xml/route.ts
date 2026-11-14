import { sitemapIds, sitemapIndexXml } from "@/lib/seo/sitemap";

// The index of the per-kind sitemaps served at /sitemap/<id>.xml (src/app/sitemap/[id]/route.ts).
export const dynamic = "force-dynamic";

export async function GET() {
  return new Response(sitemapIndexXml(await sitemapIds()), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=3600" },
  });
}
