/**
 * Only the real production site is for search engines. A preview, a staging deployment, localhost, or the production deployment
 * reached through any other address (a vercel.app alias, an IP) is not: it gets `X-Robots-Tag: noindex` and a robots.txt that disallows
 * everything, so a second copy of the site can never compete with the real one.
 */
export function isIndexableHost(host: string | null | undefined, opts: { siteUrl: string; production: boolean }): boolean {
  if (!opts.production || !host) return false;
  let siteHost: string;
  try {
    siteHost = new URL(opts.siteUrl).host.toLowerCase();
  } catch {
    return false;
  }
  return host.trim().toLowerCase() === siteHost;
}

/** True only for a Vercel production deployment (the same switch the env check uses). */
export function isProductionDeployment(raw: Record<string, string | undefined> = process.env): boolean {
  return raw.VERCEL_ENV === "production";
}

/** The request host as the proxy and robots.txt see it. */
export function indexableRequest(host: string | null | undefined): boolean {
  return isIndexableHost(host, { siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "", production: isProductionDeployment() });
}
