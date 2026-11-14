export type Header = { key: string; value: string };

/**
 * Headers every response carries (the Content-Security-Policy is per request and comes from src/proxy.ts).
 * HSTS only on the production deployment (VERCEL_ENV=production): a browser would pin http://localhost otherwise, and a preview or staging
 * host would pin its whole parent domain for two years.
 */
export function securityHeaders(production: boolean): Header[] {
  const headers: Header[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    // Razorpay opens its payment page in a popup that talks back to this window.
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ];
  if (production) headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  return headers;
}

/**
 * The paths the proxy does not run on (built assets, optimized images, the favicon). On a deployment that is not the production site they carry
 * the same noindex header every page does, so a staging image URL cannot be picked up by image search.
 */
export function nonProductionAssetRules(production: boolean): { source: string; headers: Header[] }[] {
  if (production) return [];
  const headers = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
  return [
    { source: "/_next/:path*", headers },
    { source: "/favicon.ico", headers },
  ];
}
