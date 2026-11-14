import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { env } from "@/lib/env";
import { indexableRequest } from "@/lib/seo/is-indexable-host";
import { DISALLOWED_PATHS } from "@/lib/seo/site";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host");
  // Preview, staging, localhost and any other address: nothing to crawl.
  if (!indexableRequest(host)) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/", disallow: [...DISALLOWED_PATHS] }, sitemap: `${env.siteUrl}/sitemap.xml` };
}
